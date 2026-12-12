import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  validateOperationContract, type OperationContract, type ReversibilityClass,
} from "../contracts/index.js";

import { SUPPLIER_ORDER_CONTRACTS } from "../examples/supplier-order-contracts.js";

const actions = ["reconcile", "retry", "retry_same_key", "retry_batch", "compensate",
  "human_review", "preview_again", "continue", "stop"] as const;
const states = ["pending", "committed", "ambiguous", "failed", "compensated", "rolled_back"] as const;
const failures = ["timeout_before_send", "timeout_after_send", "duplicate_delivery",
  "stale_precondition", "partial_failure", "rate_limit"] as const;
type Action = typeof actions[number];

interface ScenarioStep {
  id: string;
  operation: string;
  target: string;
  reversibility: ReversibilityClass;
  state: typeof states[number];
}

export interface Scenario {
  id: string;
  title: string;
  steps: ScenarioStep[];
  failure: { step: string; kind: typeof failures[number] };
  known: string[];
  unknown: string[];
  safe: Action[];
  forbidden: Action[];
}

function object(value: unknown, path: string, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(path + ": expected object");
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) throw new Error(path + "." + key + ": unexpected field");
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, path: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(path + ": expected text");
  return value;
}

function choose<T extends string>(value: unknown, path: string, options: readonly T[]): T {
  const choice = options.find(option => option === value);
  if (!choice) throw new Error(path + ": expected one of " + options.join(", "));
  return choice;
}

function list(value: unknown, path: string, allowEmpty = false): unknown[] {
  if (!Array.isArray(value) || (!allowEmpty && !value.length)) throw new Error(path + ": expected list");
  return value;
}

export function parseScenario(value: unknown, contracts: readonly OperationContract[] = SUPPLIER_ORDER_CONTRACTS): Scenario {
  const input = object(value, "scenario", ["id", "title", "steps", "failure", "known", "unknown", "safe", "forbidden"]);
  const ids = new Set<string>();
  const steps = list(input.steps, "steps").map((entry, i): ScenarioStep => {
    const path = `steps[${i}]`;
    const row = object(entry, path, ["id", "operation", "target", "reversibility", "state"]);
    const id = text(row.id, path + ".id");
    if (ids.has(id)) throw new Error(path + ".id: duplicate step");
    ids.add(id);
    const state = choose(row.state, path + ".state", states);
    const reversibility = choose(row.reversibility, path + ".reversibility",
      ["reversible", "compensatable", "irreversible"] as const);
    if (reversibility === "irreversible" && (state === "compensated" || state === "rolled_back")) {
      throw new Error("irreversible_rollback at " + path + ".state");
    }
    const operation = text(row.operation, path + ".operation");
    // Additional domains must supply their contracts, just as the catalogue command does.
    const matches = contracts.filter(c => c.id === operation);
    if (!matches.length) throw new Error(path + ".operation: unregistered operation " + operation);
    if (matches.some(c => c.reversibility !== reversibility)) {
      throw new Error(path + ".reversibility: conflicts with the operation contract");
    }
    return { id, state, reversibility, operation,
      target: text(row.target, path + ".target") };
  });
  const failure = object(input.failure, "failure", ["step", "kind"]);
  const step = text(failure.step, "failure.step");
  const failed = steps.find(s => s.id === step);
  if (!failed) throw new Error("failure.step: unknown step");
  const kind = choose(failure.kind, "failure.kind", failures);
  const known = list(input.known, "known").map((v, i) => text(v, `known[${i}]`));
  const unknown = list(input.unknown, "unknown", true).map((v, i) => text(v, `unknown[${i}]`));
  const safe = list(input.safe, "safe").map((v, i) => choose(v, `safe[${i}]`, actions));
  const forbidden = list(input.forbidden, "forbidden").map((v, i) => choose(v, `forbidden[${i}]`, actions));
  if (kind === "timeout_before_send" && failed.state !== "pending" && failed.state !== "failed") {
    throw new Error("timeout_before_send requires an unsent step");
  }
  if (kind === "timeout_after_send" && failed.state !== "ambiguous") {
    throw new Error("timeout_after_send requires ambiguous step state");
  }
  if (steps.some(s => s.state === "ambiguous")) {
    if (!forbidden.includes("retry")) throw new Error("forbidden: exclude blind retry while ambiguous");
    if (!unknown.length) throw new Error("unknown: describe the unresolved effect");
    if (safe.some(a => a !== "reconcile" && a !== "human_review" && a !== "stop")) {
      throw new Error("unsafe_retry at safe: resolve ambiguous effects first");
    }
  }
  if (safe.includes("compensate") && steps.some(s => s.reversibility === "irreversible" && s.state === "committed")) {
    throw new Error("irreversible_rollback at safe: require human review");
  }
  if (safe.some(a => forbidden.includes(a))) throw new Error("safe: also forbidden");
  return { id: text(input.id, "id"), title: text(input.title, "title"), steps, failure: { step, kind },
    known, unknown, safe, forbidden };
}

export function loadScenarios(dir: string, report?: (file: string, error?: string) => void,
    contracts: readonly OperationContract[] = SUPPLIER_ORDER_CONTRACTS): Scenario[] {
  const scenarios: Scenario[] = [];
  const errors: string[] = [];
  for (const name of readdirSync(dir).filter(n => n.endsWith(".json")).sort()) {
    const file = join(dir, name);
    try {
      const scenario = parseScenario(JSON.parse(readFileSync(file, "utf8")), contracts);
      if (scenarios.some(s => s.id === scenario.id)) throw new Error("duplicate scenario id");
      scenarios.push(scenario);
    } catch (error) {
      const reason = String(error);
      errors.push(file + ": " + reason);
      report?.(file, reason);
      continue;
    }
    report?.(file);
  }
  if (errors.length) throw new Error(errors.join("\n"));
  if (!scenarios.length) throw new Error(dir + ": no scenarios");
  return scenarios;
}

export function checkExamples(exports: Record<string, unknown>): void {
  let count = 0;
  for (const [key, value] of Object.entries(exports)) {
    const examples = Array.isArray(value) ? value : [value];
    examples.forEach((example, i) => {
      const name = Array.isArray(value) ? key + "[" + i + "]" : key;
      try {
        const result = validateOperationContract(example as OperationContract);
        if (!result.valid) throw new Error(result.errors[0]);
        count++;
      } catch (error) {
        throw new Error(name + ": " + String(error));
      }
    });
  }
  if (!count) throw new Error("no contracts exported");
}

/** Discover the same examples in source tests and the compiled catalogue command. */
export async function loadExampleContracts(report?: (file: string, error?: string) => void) {
  const files = readdirSync("src/examples", { recursive: true, encoding: "utf8" }).filter(f => f.endsWith(".ts")).sort();
  const contracts: OperationContract[] = [];
  const errors: string[] = [];
  for (const file of files) {
    try {
      const path = import.meta.url.endsWith(".ts") ? file : file.replace(/\.ts$/, ".js");
      const examples = await import(new URL("../examples/" + path, import.meta.url).href);
      checkExamples(examples);
      contracts.push(...Object.values(examples).flat() as OperationContract[]);
      report?.(file);
    } catch (error) {
      report?.(file, String(error));
      errors.push(file + ": " + String(error));
    }
  }
  if (errors.length) throw new Error(errors.join("\n"));
  if (!contracts.length) throw new Error("No examples found");
  return contracts;
}
