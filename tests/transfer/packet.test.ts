import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, it } from "vitest";
import { Order } from "../../src/transfer/order.js";
import { acceptProposal, compareProposal, prepare, savePacket } from "../../src/transfer/packet.js";

const cleanups: (() => void)[] = [];
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "relay-export-"));
  const order = Order.create(dir);
  cleanups.push(() => { order.close(); rmSync(dir, { recursive: true }); });
  order.approve(order.inspect().digest);
  order.advance("lost");
  order.quote(1450);
  return { dir, order };
}
afterEach(() => cleanups.splice(0).forEach(clean => clean()));

it("transfers just the selected evidence and never approval, free text or credentials", () => {
  const { dir, order } = setup();
  const review = { ...order.inspect(), summary: "private-value", credentials: "private-value" };
  const compact = prepare(review, "status");
  expect(compact.markdown).toMatch(/H42.*unknown/);
  expect(JSON.stringify(compact)).not.toMatch(/private-value|North|1450|1200|approvedBy|tokens|grantedPermissions/);
  expect(compact.proposal).toBeNull();
  order.advance();
  const full = prepare({ ...review, ...order.inspect() }, "terms");
  const path = join(dir, "packet");
  savePacket(path, full);
  expect(() => savePacket(path, full)).toThrow();
  expect(JSON.parse(readFileSync(join(path, "handoff.json"), "utf8"))).toEqual(full.data);
  expect(readFileSync(join(path, "handoff.md"), "utf8")).toContain("$14.50");
  expect(JSON.parse(readFileSync(join(path, "proposal.json"), "utf8"))).toEqual(full.proposal);
  expect(JSON.stringify(full)).not.toMatch(/private-value|approvedBy|tokens|grantedPermissions/);
  expect(order.inspect().pending).toBeNull();
});

it("rejects old evidence, arbitrary edits and substituted changes after review", () => {
  const { order } = setup();
  order.advance();
  const old = prepare(order.inspect(), "terms").proposal!;
  order.quote(1450);
  expect(() => compareProposal(order.inspect(), old)).toThrow(/stale/i);
  const proposal = { ...prepare(order.inspect(), "terms").proposal!, limit: 1450 };
  for (const bad of [{ supplier: "West" }, { approved: true }, { limit: 10.5 }, { version: 2 },
    { limit: -1 }, { limit: 9999999 }]) {
    expect(() => compareProposal(order.inspect(), { ...proposal, ...bad })).toThrow();
  }
  const diff = compareProposal(order.inspect(), proposal);
  expect(diff.text).toContain("$12.00 → $14.50");
  expect(() => acceptProposal(order, { ...proposal, limit: 1600 }, diff.digest)).toThrow();
  order.edit({ limit: 1350 });
  expect(() => acceptProposal(order, proposal, diff.digest)).toThrow(/stale/i);
  expect(order.inspect().limit).toBe(1350);
  expect(order.history().drafts).toEqual([]);
});

it("accepts exactly a reviewed correction without granting permission to run", () => {
  const { order } = setup();
  order.advance();
  const proposal = { ...prepare(order.inspect(), "terms").proposal!, limit: 1450 };
  const { digest } = compareProposal(order.inspect(), proposal);
  acceptProposal(order, proposal, digest);
  expect(order.inspect().decision).toBe("approve");
  expect(() => order.advance()).toThrow(/approval/);
  expect(() => acceptProposal(order, proposal, digest)).toThrow();
});

it("does not revive a proposal when an unchanged approval is renewed", () => {
  const dir = mkdtempSync(join(tmpdir(), "renew-"));
  cleanups.push(() => rmSync(dir, { recursive: true }));
  let now = 1000;
  const order = Order.create(dir, () => now);
  try {
    order.approve(order.inspect().digest);
    const first = order.inspect();
    const proposal = { ...prepare(first, "terms").proposal!, limit: 1450 };
    now += 601_000;
    order.approve(order.inspect().digest);
    expect(() => compareProposal(order.inspect(), proposal)).toThrow(/stale/i);
    expect(() => order.edit({ limit: 1450 }, first)).toThrow(/stale/i);
  } finally { order.close(); }
});

it("rechecks a reviewed edit inside the journal transaction", () => {
  const { dir, order } = setup();
  order.advance();
  const before = order.inspect();
  const peer = new Order(dir);
  try { peer.quote(1490); } finally { peer.close(); }
  expect(() => order.edit({ limit: 1450 }, before)).toThrow(/Stale edit/);
  expect(order.inspect().limit).toBe(1200);
});

it("offers no proposal while lookup is unresolved", () => {
  const { order } = setup();
  const packet = prepare(order.inspect(), "terms");
  expect(packet.proposal).toBeNull();
  expect(packet.markdown).not.toContain("proposal.json");
});
