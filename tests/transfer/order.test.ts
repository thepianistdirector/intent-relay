import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { Order } from "../../src/transfer/order.js";

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "relay-"));
  let now = 1_000;
  Order.create(dir, () => now).close();
  const open = () => new Order(dir, () => now);
  return { dir, open, expire: () => { now += 601_000; } };
}

it("invalidates the old review before writing to either provider, even after reverting an edit", () => {
  const { dir, open } = fixture();
  const order = open();
  try {
    const preview = order.inspect();
    expect(preview.summary).toContain("North");
    expect(preview.summary).toContain("inventory:reserve");
    order.approve(preview.digest);
    order.edit({ supplier: "West" });
    expect(() => order.approve(preview.digest)).toThrow(/stale/);
    expect(() => order.advance()).toThrow(/approval/);
    order.edit({ supplier: "North" });
    expect(() => order.advance()).toThrow(/approval/);
    expect(order.history()).toEqual({ holds: [], drafts: [] });
  } finally { order.close(); rmSync(dir, { recursive: true }); }
});

it("hands off an ambiguous hold, pauses for the new price and never submits it twice", () => {
  const { dir, open } = fixture();
  const first = open();
  first.approve(first.inspect().digest);
  first.advance("lost");
  expect(first.inspect().decision).toBe("lookup");
  first.quote(1450);
  first.close();

  const second = open();
  try {
    expect(second.inspect().summary).toMatch(/H42.*unknown/);
    expect(second.inspect().summary).toContain("$14.50");
    expect(() => second.edit({ units: 5 })).toThrow();
    second.advance("offline");
    expect(second.inspect().decision).toBe("lookup");
    second.advance();
    expect(second.inspect().decision).toBe("price");
    expect(() => second.approve(second.inspect().digest)).toThrow(/price/);
    expect(second.history().drafts).toHaveLength(0);
    second.edit({ limit: 1450 });
    expect(() => second.advance()).toThrow(/approval/);
    second.approve(second.inspect().digest);
    second.advance("lost");
    second.advance();
    second.advance();
    expect(second.inspect().decision).toBe("complete");
    expect(second.history().holds).toHaveLength(1);
    expect(second.history().drafts).toHaveLength(1);
    expect(second.history().drafts[0]).toMatchObject({ price: 1450, units: 10 });
    expect(second.audit().join("\n")).toMatch(/H42.*confirmed/);
  } finally { second.close(); rmSync(dir, { recursive: true }); }
});

it("allows a lookup after expiry but blocks the following write", () => {
  const { dir, open, expire } = fixture();
  const order = open();
  try {
    order.approve(order.inspect().digest);
    order.advance("lost");
    expire();
    order.advance();
    expect(() => order.advance()).toThrow(/approval/);
    expect(order.history().drafts).toHaveLength(0);
  } finally { order.close(); rmSync(dir, { recursive: true }); }
});

it("rejects invalid values and refuses to hide a price change below the ceiling", () => {
  const { dir, open } = fixture();
  const order = open();
  try {
    for (const n of [0, -1, 1.5, NaN, 1e10]) expect(() => order.edit({ units: n })).toThrow();
    order.approve(order.inspect().digest);
    order.quote(1050);
    expect(() => order.advance()).toThrow(/approval/);
    expect(order.history().holds).toHaveLength(0);
  } finally { order.close(); rmSync(dir, { recursive: true }); }
});

it("does not consume a write on a pre-send timeout or after changing only the quote", () => {
  const { dir, open } = fixture();
  const order = open();
  try {
    order.approve(order.inspect().digest);
    order.advance("before");
    expect(order.history().holds).toHaveLength(0);
    order.advance();
    order.quote(1100);
    expect(() => order.advance()).toThrow(/approval/);
    expect(order.history().holds).toHaveLength(1);
    expect(order.history().drafts).toHaveLength(0);
  } finally { order.close(); rmSync(dir, { recursive: true }); }
});

it("offline cannot submit, including when another client already resolved the lookup", () => {
  const { dir, open } = fixture();
  const order = open();
  const peer = open();
  try {
    order.approve(order.inspect().digest);
    expect(() => order.advance("offline")).toThrow(/offline/i);
    expect(order.history()).toEqual({ holds: [], drafts: [] });
    order.advance("lost");
    expect(order.inspect().pending).toBe("H42");
    peer.advance();
    expect(() => order.advance("offline")).toThrow(/offline/i);
    expect(order.history().holds).toHaveLength(1);
    expect(order.history().drafts).toHaveLength(0);
  } finally { order.close(); peer.close(); rmSync(dir, { recursive: true }); }
});

it.each(["missing", "empty", "inconsistent"])("refuses a journal that is %s over surviving effects", async fault => {
  const { dir, open } = fixture();
  const order = open();
  order.approve(order.inspect().digest);
  order.advance();
  order.close();
  const path = join(dir, "review.db");
  try {
    if (fault === "missing") rmSync(path);
    else {
      const { DatabaseSync } = await import("node:sqlite");
      const db = new DatabaseSync(path);
      db.exec(fault === "empty" ? "DELETE FROM orders" :
        "UPDATE orders SET body=json_set(body, '$.id', 'other')");
      db.close();
    }
    expect(() => open()).toThrow();
  } finally { rmSync(dir, { recursive: true }); }
});

it.each(["H42", "D42"] as const)("an old worker cannot consume a replacement %s intent", key => {
  const { dir, open } = fixture();
  const first = open();
  const peer = open();
  try {
    first.approve(first.inspect().digest);
    if (key === "D42") first.advance();
    // Run the peer after the first worker commits its intent, before it can send.
    const exec = DatabaseSync.prototype.exec;
    let paused = false;
    const hook = vi.spyOn(DatabaseSync.prototype, "exec").mockImplementation(function (this: DatabaseSync, sql) {
      exec.call(this, sql);
      if (!paused && sql === "COMMIT") {
        paused = true;
        expect(peer.advance().decision).toBe("approve");
        peer.approve(peer.inspect().digest);
        expect(peer.advance("lost").pending).toBe(key);
        if (key === "H42") peer.quote(1450);
      }
    });
    try { expect(first.advance().pending).toBe(key); } finally { hook.mockRestore(); }
    expect(paused).toBe(true);
    const next = open();
    try {
      expect(next.advance().decision).toBe(key === "H42" ? "price" : "complete");
      expect(next.history().holds).toHaveLength(1);
      expect(next.history().drafts).toHaveLength(key === "D42" ? 1 : 0);
      expect(next.audit().filter(s => s.includes(key + " confirmed by lookup"))).toHaveLength(1);
    } finally { next.close(); }
  } finally { first.close(); peer.close(); rmSync(dir, { recursive: true }); }
});

it.each(["inventory.db", "orders.db"])("never infers absence from a mismatched row key in %s", file => {
  const { dir, open } = fixture();
  const buyer = open();
  try {
    buyer.approve(buyer.inspect().digest);
    if (file === "orders.db") buyer.advance();
    buyer.advance("lost");
    const db = new DatabaseSync(join(dir, file));
    try {
      db.exec("UPDATE effects SET id='mismatched'");
      expect(() => open()).toThrow(/provider/i);
      expect(() => buyer.advance()).toThrow(/provider/i);
      expect(buyer.inspect().decision).toBe("lookup");
      expect(db.prepare("SELECT count(*) AS n FROM effects").get()?.n).toBe(1);
    } finally { db.close(); }
  } finally { buyer.close(); rmSync(dir, { recursive: true }); }
});

it.each([-1, 0, 0.5, 100001])("refuses invalid stored quote %s before review", price => {
  const { dir, open } = fixture();
  const buyer = open();
  try {
    const db = new DatabaseSync(join(dir, "review.db"));
    try { db.prepare("UPDATE orders SET body=json_set(body, '$.price', ?)").run(price); }
    finally { db.close(); }
    expect(() => open()).toThrow(/cents/);
    expect(() => buyer.inspect()).toThrow(/cents/);
  } finally { buyer.close(); rmSync(dir, { recursive: true }); }
});

it("cleans up a failed initialization without touching a previous workspace", () => {
  const dir = mkdtempSync(join(tmpdir(), "relay-create-"));
  const hook = vi.spyOn(DatabaseSync.prototype, "exec").mockImplementationOnce(() => { throw new Error("disk full"); });
  try {
    try { expect(() => Order.create(dir)).toThrow("disk full"); } finally { hook.mockRestore(); }
    const buyer = Order.create(dir);
    try {
      expect(() => Order.create(dir)).toThrow(/exists/);
      const peer = new Order(dir);
      try { expect(peer.inspect().id).toBe(buyer.inspect().id); } finally { peer.close(); }
    } finally { buyer.close(); }
  } finally { rmSync(dir, { recursive: true }); }
});

it("refuses pending work after both confirmations without appending a second D42", () => {
  const { dir, open } = fixture();
  const buyer = open();
  try {
    buyer.approve(buyer.inspect().digest);
    buyer.advance();
    buyer.advance();
    const db = new DatabaseSync(join(dir, "review.db"));
    try { db.exec("UPDATE orders SET body=json_set(body, '$.pending', 'D42')"); }
    finally { db.close(); }
    expect(() => open()).toThrow(/journal/);
    expect(() => buyer.inspect()).toThrow(/journal/);
    expect(() => buyer.advance()).toThrow(/journal/);
    expect(buyer.audit().filter(line => line.includes("D42 confirmed"))).toHaveLength(1);
    expect(buyer.history().drafts).toHaveLength(1);
  } finally { buyer.close(); rmSync(dir, { recursive: true }); }
});
