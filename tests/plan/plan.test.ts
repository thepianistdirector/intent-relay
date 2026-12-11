import { expect, it } from "vitest";
import { computePlanDigest, type Plan } from "../../src/plan/plan.js";
import { CHECK_STOCK_CONTRACT as contract } from "../../src/examples/supplier-order-contracts.js";

const action = {
  operationId: contract.id,
  target: { service: contract.service, resourceType: "sku", resourceId: "42" },
  args: { sku: "42", warehouse: "east" }, preconditions: {},
};
const a = { id: "a", contract, action, dependsOn: [] };
const b = { ...a, id: "b" };
const digest = (...steps: Plan["steps"]) => computePlanDigest({ id: "job", steps });

it("binds ordered steps, dependencies, provider capabilities and arguments independent of key order", () => {
  const expected = digest(a, b);
  expect(digest({ ...a, action: { ...action, args: { warehouse: "east", sku: "42" } } }, b)).toBe(expected);
  expect(digest({ ...a, action: { ...action, args: { sku: "42" } } }, b)).not.toBe(expected);
  expect(digest(b, a)).not.toBe(expected);
  expect(digest(a, { ...b, dependsOn: ["a"] })).not.toBe(expected);
  expect(digest({ ...a, contract: { ...contract, idempotency: "none" } }, b)).not.toBe(expected);
});

it("refuses empty plans, duplicate IDs, unknown dependencies, forward references and cycles", () => {
  expect(() => digest()).toThrow(/empty/);
  expect(() => digest(a, a)).toThrow(/duplicate/);
  expect(() => digest({ ...b, dependsOn: ["x"] })).toThrow(/unknown/);
  expect(() => digest({ ...a, dependsOn: ["b"] }, b)).toThrow(/order/);
  expect(() => digest({ ...a, dependsOn: ["b"] }, { ...b, dependsOn: ["a"] })).toThrow(/cycle/);
});
