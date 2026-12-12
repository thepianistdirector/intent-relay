import { expect, it } from "vitest";
import { approvePlan, verifyPlanApproval } from "../../src/plan/approval.js";
import { HOLD_RESERVATION_CONTRACT as hold, CREATE_DRAFT_ORDER_CONTRACT as draft }
  from "../../src/examples/supplier-order-contracts.js";

const steps = [
  { id: "hold", dependsOn: [] as string[], contract: hold, action: {
    operationId: hold.id, target: { service: hold.service, resourceType: "sku", resourceId: "42" },
    args: { qty: 10 }, preconditions: { inventorySnapshotVersion: 1, minAvailableStock: 10 },
  } },
  { id: "draft", dependsOn: ["hold"], contract: draft, action: {
    operationId: draft.id, target: { service: draft.service, resourceType: "draft", resourceId: "D42" },
    args: { qty: 10 }, preconditions: { reservationId: "H42" },
  } },
];
const plan = { id: "job", steps };
const input = {
  approvedBy: "buyer", approvedAt: "2026-12-01T12:00:00Z", expiresAt: "2026-12-01T12:10:00Z",
  grantedPermissions: ["inventory:reserve", "orders:draft:write"],
};
const approval = approvePlan(plan, input);
const now = "2026-12-01T12:01:00Z";

it("verifies an unchanged plan and checks every step at the supplied time", () => {
  expect(verifyPlanApproval(plan, approval, now).valid).toBe(true);
  expect(verifyPlanApproval(plan, approval, "2026-12-01T12:11:00Z")).toMatchObject({
    valid: false, issues: [{ stepId: "hold", reason: "approval_expired" }, { stepId: "draft", reason: "approval_expired" }],
  });
  expect(() => approvePlan(plan, { ...input, grantedPermissions: ["inventory:reserve"] })).toThrow(/permission/);
  const revoked = structuredClone(approval);
  const [first, last] = revoked.steps;
  expect(verifyPlanApproval(plan, { ...revoked, steps: [first!, { ...last!, token: {
    ...last!.token, grantedPermissions: [],
  } }] }, now)).toMatchObject({ valid: false, issues: [{ stepId: "draft", reason: "missing_permissions" }] });
});

it.each([
  ["arguments", (p: typeof plan) => { p.steps[1]!.action.args.qty++; }],
  ["target", (p: typeof plan) => { p.steps[1]!.action.target.resourceId = "other"; }],
  ["preconditions", (p: typeof plan) => { p.steps[1]!.action.preconditions.reservationId = "H2"; }],
] as const)("names the step with changed %s", (reason, edit) => {
  const proposed = structuredClone(plan);
  edit(proposed);
  expect(verifyPlanApproval(proposed, approval, now)).toMatchObject({
    valid: false, issues: [{ stepId: "draft", reason }],
  });
});

it("fails closed on topology, job identity, missing or extra steps", () => {
  for (const changed of [
    { ...plan, id: "another" }, { ...plan, steps: steps.slice(0, 1) },
    { ...plan, steps: steps.map(s => ({ ...s, dependsOn: [] })) },
    { ...plan, steps: [...steps, { ...steps[0]!, id: "extra" }] },
    { ...plan, steps: [...steps].reverse() },
  ]) expect(verifyPlanApproval(changed, approval, now).valid).toBe(false);
});

it("identifies the step with changed dependencies and limits each grant to its action", () => {
  const edited = structuredClone(plan);
  edited.steps[1]!.dependsOn = [];
  expect(verifyPlanApproval(edited, approval, now)).toMatchObject({
    valid: false, issues: [{ stepId: "draft", reason: "dependencies" }],
  });
  expect(approval.steps[0]!.token.grantedPermissions).toEqual(["inventory:reserve"]);
});
