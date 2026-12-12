import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Provider } from "../../src/transfer/providers.js";
import { expect, it, vi } from "vitest";
import { Order, readReview } from "../../src/transfer/order.js";
import { advise, operate, suggestLimit } from "../../src/transfer/assistant.js";
import { prepare } from "../../src/transfer/packet.js";

it("keeps an accepted workshop cut visible across cancellation, takeover and partial recovery", () => {
  const dir = mkdtempSync(join(tmpdir(), "relay-remedy-"));
  let order = Order.create(dir);
  try {
    expect(() => order.simulateCut()).toThrow();
    order.approve(order.inspect().digest);
    order.advance("lost");
    expect(() => order.simulateCut()).toThrow();
    order.advance();
    const old = order.inspect().digest;
    order.simulateCut();
    expect(order.inspect().decision).toBe("operator");
    expect(order.inspect().summary).toContain("C42");
    expect(() => order.requestRelease(old)).toThrow(/stale/i);
    expect(() => order.simulateRelease()).toThrow();
    expect(() => order.advance()).toThrow();
    expect(() => order.edit({ limit: 1500 })).toThrow();
    const review = order.inspect();
    expect(review.summary).toContain("inventory:release");
    order.approveRelease(review.digest, ["inventory:release"]);
    order.requestRelease(review.digest);
    expect(() => order.requestRelease(review.digest)).toThrow();
    order.close();

    order = new Order(dir);
    const exported = prepare(order.inspect());
    expect(exported.markdown).toContain("unconfirmed");
    expect(exported.markdown).toContain("irreversible");
    expect(exported.markdown).not.toContain("North");
    expect(advise(exported.data, "did we undo this?").text).toContain("unconfirmed");
    expect(() => suggestLimit(exported.data, {})).toThrow();
    expect(order.history().drafts).toHaveLength(0);
    order.simulateRelease();
    expect(() => order.simulateRelease()).toThrow();
    const end = order.inspect();
    expect(end.summary).toContain("H42 release confirmed");
    expect(end.summary).toContain("C42 remains irreversible");
    expect(operate(end, "commitments.inspect")).toMatchObject({ remedy: "released" });
    expect(prepare(end, "terms").proposal).toBeNull();
    expect(order.audit().filter(s => s.includes("R42 confirmed"))).toHaveLength(1);
    expect(() => order.advance()).toThrow();
  } finally { order.close(); rmSync(dir, { recursive: true }); }
});

it("requires a current scoped release approval and never confuses a request with R42", () => {
  const dir = mkdtempSync(join(tmpdir(), "relay-scope-"));
  let now = 1000;
  const order = Order.create(dir, () => now);
  try {
    order.approve(order.inspect().digest);
    order.advance();
    order.simulateCut();
    const digest = order.inspect().digest;
    expect(() => order.requestRelease(digest)).toThrow(/approval/i);
    expect(() => order.approveRelease(digest, [])).toThrow(/permission/i);
    order.approveRelease(digest, ["inventory:release"]);
    now += 601_000;
    expect(() => order.requestRelease(digest)).toThrow(/expired/i);
    expect(order.inspect().remedy).toBe("cut");
    order.approveRelease(digest, ["inventory:release"]);
    order.requestRelease(digest);
    expect(prepare(order.inspect()).markdown).not.toContain("No outstanding receipt");
  } finally { order.close(); rmSync(dir, { recursive: true }); }
});

it("refuses a draft against a historical receipt after an outside release", () => {
  const dir = mkdtempSync(join(tmpdir(), "relay-external-"));
  const order = Order.create(dir);
  const inventory = new Provider(dir, "H42");
  try {
    order.approve(order.inspect().digest);
    order.advance();
    inventory.record(order.inspect().id, "requested");
    inventory.record(order.inspect().id, "released");
    expect(() => order.advance()).toThrow(/active reservation/i);
    expect(() => order.simulateCut()).toThrow(/operator/i);
    const reopened = new Order(dir);
    try {
      for (const buyer of [order, reopened]) {
        const review = buyer.inspect();
        expect(review.decision).toBe("operator");
        expect(review.summary).toMatch(/outside/i);
        expect(review.summary).not.toMatch(/C42|still held/);
        expect(prepare(review, "terms").proposal).toBeNull();
        expect(advise(prepare(review).data, "retry").action).toBe("operator");
        expect(() => buyer.simulateCut()).toThrow();
      }
    } finally { reopened.close(); }
    expect(order.history().drafts).toHaveLength(0);
  } finally { inventory.close(); order.close(); rmSync(dir, { recursive: true }); }
});

it.each(["requested", "released"] as const)("reconciles a crash after provider recorded %s", event => {
  const dir = mkdtempSync(join(tmpdir(), "relay-remedy-interrupted-"));
  const order = Order.create(dir);
  try {
    order.approve(order.inspect().digest);
    order.advance();
    order.simulateCut();
    const digest = order.inspect().digest;
    order.approveRelease(digest, ["inventory:release"]);
    if (event === "released") order.requestRelease(digest);
    const peer = new Order(dir);
    const record = Provider.prototype.record;
    const interruption = vi.spyOn(Provider.prototype, "record").mockImplementation(function (
      this: Provider, id, action,
    ) {
      record.call(this, id, action);
      throw new Error("interrupted after provider commit");
    });
    try {
      expect(() => event === "requested" ? order.requestRelease(digest) : order.simulateRelease())
        .toThrow(/interrupted/);
    } finally { interruption.mockRestore(); order.close(); }
    try {
      expect(() => prepare(peer.inspect())).toThrow(/reconcile R42/);
      expect(() => peer.simulateCut()).toThrow(/reconcile R42/);
    } finally { peer.close(); }
    for (let i = 0; i < 2; i++) {
      const resumed = new Order(dir);
      try {
        expect(resumed.inspect().remedy).toBe(event);
        expect(resumed.history().drafts).toHaveLength(0);
        expect(resumed.audit().filter(line => line.includes("recovered " + event))).toHaveLength(1);
        expect(() => resumed.advance()).toThrow();
      } finally { resumed.close(); }
    }
  } finally { rmSync(dir, { recursive: true }); }
});

it("keeps outside release evidence visible in the journal after reopening", () => {
  const dir = mkdtempSync(join(tmpdir(), "outside-"));
  const order = Order.create(dir);
  const inventory = new Provider(dir, "H42");
  try {
    order.approve(order.inspect().digest);
    order.advance();
    const id = order.inspect().id;
    inventory.record(id, "requested");
    inventory.record(id, "released");
    for (let i = 0; i < 2; i++) {
      const buyer = new Order(dir);
      try {
        expect(buyer.inspect().decision).toBe("operator");
        expect(readReview(dir).decision).toBe("operator");
        expect(buyer.audit().filter(line => line.includes("Outside release"))).toHaveLength(1);
        expect(buyer.history().drafts).toHaveLength(0);
      } finally { buyer.close(); }
    }
  } finally { inventory.close(); order.close(); rmSync(dir, { recursive: true }); }
});

it("excludes a concurrent release between the H42 check and D42 submission", () => {
  const dir = mkdtempSync(join(tmpdir(), "relay-race-"));
  const order = Order.create(dir);
  const outside = new Provider(dir, "H42");
  const id = order.inspect().id;
  try {
    order.approve(order.inspect().digest);
    order.advance();
    let raced = false;
    const apply = Provider.prototype.apply;
    const hook = vi.spyOn(Provider.prototype, "apply").mockImplementation(function (this: Provider, receipt) {
      if (receipt.key === "D42") {
        raced = true;
        try {
          outside.record(id, "requested");
          outside.record(id, "released");
        } catch (error) {
          if (!/locked/.test(String(error))) throw error;
        }
      }
      apply.call(this, receipt);
    });
    try { order.advance(); } finally { hook.mockRestore(); }
    expect(raced).toBe(true);
    expect(outside.releaseStatus(id)).toBeNull();
    expect(order.history().drafts).toHaveLength(1);
    expect(() => outside.record(id, "requested")).toThrow(/draft/i);
    const reopened = new Order(dir);
    try { expect(reopened.inspect().decision).toBe("complete"); } finally { reopened.close(); }
  } finally { order.close(); outside.close(); rmSync(dir, { recursive: true }); }
});

it.each(["id='other'", "event='unsupported'"])("refuses inconsistent release history (%s)", change => {
  const dir = mkdtempSync(join(tmpdir(), "relay-status-"));
  const buyer = Order.create(dir);
  const other = new Provider(dir, "H42");
  try {
    buyer.approve(buyer.inspect().digest);
    buyer.advance();
    const id = buyer.inspect().id;
    other.record(id, "requested");
    other.record(id, "released");
    const db = new DatabaseSync(join(dir, "inventory.db"));
    try { db.exec("UPDATE releases SET " + change + (change.startsWith("event") ? " WHERE event='released'" : "")); }
    finally { db.close(); }
    expect(() => new Order(dir)).toThrow(/release history/i);
    expect(() => buyer.advance()).toThrow(/release history/i);
    expect(buyer.history().drafts).toHaveLength(0);
  } finally { buyer.close(); other.close(); rmSync(dir, { recursive: true }); }
});
