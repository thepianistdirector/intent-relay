import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, it } from "vitest";
import { Order } from "../../src/transfer/order.js";
import { acceptProposal, compareProposal, prepare, savePacket } from "../../src/transfer/packet.js";

const cleanups: (() => void)[] = [];
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "relay-export-"));
  const order = new Order(dir);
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
  const full = prepare(review, "terms");
  const path = join(dir, "packet");
  savePacket(path, full);
  expect(() => savePacket(path, full)).toThrow();
  expect(JSON.parse(readFileSync(join(path, "handoff.json"), "utf8"))).toEqual(full.data);
  expect(readFileSync(join(path, "handoff.md"), "utf8")).toContain("$14.50");
  expect(JSON.parse(readFileSync(join(path, "proposal.json"), "utf8"))).toEqual(full.proposal);
  expect(JSON.stringify(full)).not.toMatch(/private-value|approvedBy|tokens|grantedPermissions/);
  expect(order.inspect().pending).toBe("H42");
});

it("rejects old evidence, arbitrary edits and substituted changes after review", () => {
  const { order } = setup();
  const old = prepare(order.inspect(), "terms").proposal!;
  order.advance();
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
