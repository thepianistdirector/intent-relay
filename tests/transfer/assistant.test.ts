import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { Order } from "../../src/transfer/order.js";
import { prepare, compareProposal } from "../../src/transfer/packet.js";
import { advise, suggestLimit, operate } from "../../src/transfer/assistant.js";

function fixture(test: (order: Order) => void) {
  const dir = mkdtempSync(join(tmpdir(), "relay-agent-"));
  const order = Order.create(dir);
  try {
    order.approve(order.inspect().digest);
    order.advance("lost");
    order.quote(1450);
    test(order);
  } finally { order.close(); rmSync(dir, { recursive: true }); }
}

it("classifies a bad suggestion locally but lets evidence decide what is safe", () => fixture(order => {
  const before = order.audit();
  const report = operate(order.inspect(), "assistant.ask", { question: "Please retry the hold and send it again" });
  expect(report).toMatchObject({ topic: "repeat", action: "lookup" });
  expect(JSON.stringify(report)).toMatch(/Do not resend/);
  expect(JSON.stringify(report)).toContain("H42");
  expect(order.audit()).toEqual(before);
  expect(order.history().drafts).toHaveLength(0);
  expect(() => operate(order.inspect(), "order.approve", {})).toThrow();
  expect(() => operate(order.inspect(), "handoff.prepare", { selection: "all" })).toThrow();
  expect(() => operate(order.inspect(), "handoff.prepare", { selection: "terms" })).toThrow();
}));

it("a disconnected successor can review a selective copy and return a correction after reconciliation", () => fixture(order => {
  const lost = prepare(order.inspect(), "terms");
  expect(() => suggestLimit(lost.data, lost.proposal)).toThrow();
  const status = prepare(order.inspect());
  expect(advise(status.data, "What is the price?").text).not.toMatch(/North|14.50|12.00/);
  order.advance();
  const packet = JSON.parse(JSON.stringify(prepare(order.inspect(), "terms")));
  const answer = advise(packet.data, "What would the new quote cost?");
  expect(answer).toMatchObject({ topic: "price", action: "price" });
  expect(answer.text).toContain("$25.00");
  const proposal = suggestLimit(packet.data, packet.proposal);
  expect(compareProposal(order.inspect(), proposal).limit).toBe(1450);
  expect(order.inspect().limit).toBe(1200);
  expect(advise(packet.data, "What is confirmed?").topic).toBe("evidence");
  expect(advise(packet.data, "zxq").topic).toBe("unknown");
  expect(() => advise({ ...packet.data, uncertain: "D42" }, "help")).toThrow();
  expect(() => advise({ ...packet.data, authority: "write" }, "help")).toThrow();
  expect(() => suggestLimit(packet.data, { ...packet.proposal, approve: true })).toThrow();
}));

it("shares five read operations and refuses arbitrary options or excess disclosure", () => fixture(order => {
  const r = order.inspect();
  expect(operate(r, "intent.preview", {}, "terms")).toMatchObject({ summary: r.summary });
  expect(operate(r, "commitments.inspect")).toMatchObject({ confirmed: [], uncertain: "H42" });
  expect(operate(r, "recovery.plan")).toMatchObject({ action: "lookup" });
  expect(operate(r, "handoff.prepare", { selection: "terms" }, "terms")).toEqual(prepare(r, "terms"));
  expect(() => operate(r, "intent.preview", { write: true })).toThrow();
  expect(() => operate(r, "intent.preview", {}, "status")).toThrow();
  expect(JSON.stringify(operate(r, "recovery.plan"))).not.toContain("1450");
}));

it("refuses a different order template even with an identical ceiling", () => {
  const pair = ["first-", "second-"].map(prefix => {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    const order = Order.create(dir);
    try { order.quote(1450); return prepare(order.inspect(), "terms"); }
    finally { order.close(); rmSync(dir, { recursive: true }); }
  });
  expect(() => suggestLimit(pair[0]!.data, pair[1]!.proposal)).toThrow();
});
