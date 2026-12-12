import { expect, it } from "vitest";
import { checkExamples } from "../src/scenarios/index.js";
import { DISPATCH_SUPPLIER_EMAIL_CONTRACT as mail } from "../src/examples/supplier-order-contracts.js";

it("reports the export that makes a contract file unsafe, including a contract in a collection", () => {
  expect(() => checkExamples({ mail })).not.toThrow();
  const bad = { ...mail, phases: { ...mail.phases, compensate: { supported: true, description: "unsend" } } };
  expect(() => checkExamples({ contracts: [mail, bad] })).toThrow(/contracts\[1\].*Irreversible/);
  expect(() => checkExamples({})).toThrow(/no contracts/);
});
