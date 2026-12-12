import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { loadExampleContracts, loadScenarios, parseScenario } from "../../src/scenarios/index.js";

const sample = {
  id: "hold", title: "Lost hold receipt",
  steps: [{ id: "reserve", operation: "reservation.hold_units", target: "SKU-42",
    reversibility: "reversible", state: "ambiguous" }],
  failure: { step: "reserve", kind: "timeout_after_send" },
  known: ["H42 submitted"], unknown: ["H42 applied"],
  safe: ["reconcile"], forbidden: ["retry"],
};

it("loads the supplied files and accepts a reconcile-only decision", async () => {
  const contracts = await loadExampleContracts();
  expect(loadScenarios("scenarios", undefined, contracts).length).toBeGreaterThan(0);
  expect(parseScenario(sample)).toEqual(sample);
});

it.each(["rolled_back", "compensated"])("rejects irreversible effects marked %s", state => {
  expect(() => parseScenario({ ...sample, steps: [
    { ...sample.steps[0], state, reversibility: "irreversible" },
  ] })).toThrow(/irreversible_rollback.*steps\[0\].state/);
});

it("rejects unsafe actions even when they accompany a safe one", () => {
  for (const safe of [["retry"], ["reconcile", "retry_same_key"], ["compensate"]]) {
    expect(() => parseScenario({ ...sample, safe })).toThrow(/unsafe_retry.*safe/);
  }
  expect(() => parseScenario({ ...sample, failure: { ...sample.failure, step: "other" } })).toThrow(/failure.step/);
  expect(() => parseScenario({ ...sample, steps: [...sample.steps, ...sample.steps] })).toThrow(/duplicate/);
  expect(() => parseScenario({ ...sample, steps: [{ ...sample.steps[0], state: "committed" }] })).toThrow(/state/);
  expect(() => parseScenario({ ...sample, unknown: [] })).toThrow(/unknown/);
});

it("identifies a malformed file and field, invalid JSON and duplicate IDs", () => {
  const dir = mkdtempSync(join(tmpdir(), "relay-cases-"));
  try {
    const path = join(dir, "bad.json");
    writeFileSync(path, JSON.stringify({ ...sample, steps: [{ ...sample.steps[0], operation: "" }] }));
    expect(() => loadScenarios(dir)).toThrow(/bad.json.*steps\[0\].operation/);
    writeFileSync(path, "{");
    expect(() => loadScenarios(dir)).toThrow(/bad.json/);
    writeFileSync(path, JSON.stringify(sample));
    writeFileSync(join(dir, "other.json"), JSON.stringify(sample));
    expect(() => loadScenarios(dir)).toThrow(/duplicate/);
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});

it("rejects a rollback disguised by a false operation classification", () => {
  expect(() => parseScenario({ ...sample, failure: { ...sample.failure, kind: "partial_failure" },
    steps: [{ ...sample.steps[0], operation: "supplier.dispatch_email", state: "rolled_back" }],
  })).toThrow(/reversibility/);
});

it("requires an explicit retry prohibition for ambiguous writes", () => {
  expect(() => parseScenario({ ...sample, forbidden: ["compensate"] })).toThrow(/forbidden/);
});

it("never treats a pre-send timeout as an ambiguous submission", () => {
  expect(() => parseScenario({ ...sample, failure: { ...sample.failure, kind: "timeout_before_send" } }))
    .toThrow(/timeout_before_send/);
});

it.each(["notification.post_slack", "unknown.operation"])("requires a registered operation for %s", operation => {
  const dir = mkdtempSync(join(tmpdir(), "relay-registry-"));
  const input = { ...sample, failure: { ...sample.failure, kind: "partial_failure" },
    steps: [{ ...sample.steps[0], operation, state: "rolled_back" }] };
  try {
    writeFileSync(join(dir, "example.json"), JSON.stringify(input));
    expect(() => parseScenario(input)).toThrow(/operation/);
    expect(() => loadScenarios(dir)).toThrow(/operation/);
  } finally { rmSync(dir, { recursive: true }); }
});

it("accepts a registered irreversible notification but rejects a false rollback", async () => {
  const dir = mkdtempSync(join(tmpdir(), "relay-extra-"));
  const examples = await loadExampleContracts();
  const email = examples.find(contract => contract.id === "supplier.dispatch_email")!;
  const notice = { ...email, id: "notification.example" };
  const registry = [...examples, notice];
  const input = { ...sample, safe: ["human_review"],
    steps: [{ ...sample.steps[0], operation: notice.id, reversibility: notice.reversibility }] };
  const file = join(dir, "notice.json");
  try {
    writeFileSync(file, JSON.stringify(input));
    expect(() => loadScenarios(dir)).toThrow(/unregistered/);
    expect(loadScenarios(dir, undefined, registry)).toEqual([input]);
    writeFileSync(file, JSON.stringify({ ...input, failure: { ...input.failure, kind: "partial_failure" },
      steps: [{ ...input.steps[0], reversibility: "reversible", state: "rolled_back" }] }));
    expect(() => loadScenarios(dir, undefined, registry)).toThrow(/reversibility/);
  } finally { rmSync(dir, { recursive: true }); }
});
