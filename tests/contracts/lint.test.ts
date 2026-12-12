import { expect, it } from "vitest";
import { lintContract } from "../../src/contracts/index.js";
import type { OperationContract } from "../../src/contracts/index.js";
import {
  DISPATCH_SUPPLIER_EMAIL_CONTRACT as email, HOLD_RESERVATION_CONTRACT as hold,
  CREATE_DRAFT_ORDER_CONTRACT as order, SUPPLIER_ORDER_CONTRACTS,
} from "../../src/examples/supplier-order-contracts.js";

const cases: [string, string, OperationContract][] = [
  ["missing_reconcile", "phases.reconcile", { ...email, phases: { ...email.phases,
    reconcile: { ...email.phases.reconcile, description: "" } } }],
  ["missing_reconcile", "phases.reconcile", { ...email, phases: { ...email.phases,
    reconcile: { ...email.phases.reconcile, strategy: "query_by_resource_state" } } }],
  ["missing_recovery", "recoveryGuidance", { ...email, recoveryGuidance: "Retry immediately" }],
  ["missing_compensation", "phases.compensate", { ...order, phases: { ...order.phases,
    compensate: { supported: false, description: "" } } }],
  ["missing_preconditions", "requiredPreconditions", { ...hold, requiredPreconditions: [] }],
  ["broad_permission", "requiredPermissions", { ...hold, requiredPermissions: ["inventory:*"] }],
  ["broad_permission", "requiredPermissions", { ...hold, requiredPermissions: ["inventory:reserve", "orders:admin"] }],
];

it.each(cases)("explains %s with a field and fix", (id, field, contract) => {
  const finding = lintContract(contract).find(f => f.rule === id);
  expect(finding?.severity).toBe("error");
  expect(finding?.message).toContain(field);
  expect(finding?.fix.length).toBeGreaterThan(15);
});

it("accepts narrow grants, read-only lookups and documented manual review", () => {
  for (const contract of SUPPLIER_ORDER_CONTRACTS) expect(lintContract(contract)).toEqual([]);
});

it.each(["No manual review needed. Resend automatically.", "Retry immediately without human review",
  "Do not ask an operator to check the receipt."])("rejects negated guidance %s", recoveryGuidance => {
  expect(lintContract({ ...email, recoveryGuidance }).some(f => f.rule === "missing_recovery")).toBe(true);
});

it("names the unrelated scope in a notification grant", () => {
  const notification = { ...email, id: "notification.post_slack", requiredPermissions: ["slack:notify:send"] };
  expect(lintContract(notification)).toEqual([]);
  const widened = { ...notification, requiredPermissions: [...notification.requiredPermissions, "orders:draft:write"] };
  expect(lintContract(widened).find(f => f.rule === "broad_permission")?.message).toContain("orders:draft:write");
});

it.each(["Do not ask a person to check. Resend immediately.", "Never contact a person."])(
  "rejects a negated request for a person (%s)", recoveryGuidance => {
    expect(lintContract({ ...email, recoveryGuidance }).map(f => f.rule)).toContain("missing_recovery");
  },
);

it.each(["Do not resend, ask a human to check.", "Do not retry automatically; ask a human operator to check H42."])(
  "keeps the retry warning separate from the review request (%s)", recoveryGuidance => {
    expect(lintContract({ ...email, recoveryGuidance })).toEqual([]);
  },
);

it.each(["Do not, under any circumstances, ask a person to check. Resend immediately.",
  "Never, even on failure, contact a human operator."])("rejects interrupted prohibitions (%s)", recoveryGuidance => {
  expect(lintContract({ ...email, recoveryGuidance }).map(f => f.rule)).toContain("missing_recovery");
});

it("allows an explicit review requirement before a retry", () => {
  const recoveryGuidance = "Ask an operator to check H42; never retry without operator review.";
  expect(lintContract({ ...email, recoveryGuidance })).toEqual([]);
});
