import { createHash } from "node:crypto";
import {
  canonicalizeJson, computeActionDigest,
  type JsonValue, type OperationContract, type ProposedAction,
} from "../contracts/index.js";

export interface PlanStep {
  readonly id: string;
  readonly contract: OperationContract;
  readonly action: ProposedAction;
  readonly dependsOn: readonly string[];
}

export interface Plan {
  readonly id: string;
  readonly steps: readonly PlanStep[];
}

function checkOrder(plan: Plan): void {
  if (!plan.id.trim() || !Array.isArray(plan.steps) || !plan.steps.length) throw new Error("empty plan or id");
  const byId = new Map<string, PlanStep>();
  for (const step of plan.steps) {
    if (!step.id.trim() || byId.has(step.id)) throw new Error(`empty or duplicate step: ${step.id}`);
    if (!Array.isArray(step.dependsOn)) throw new Error(`invalid dependencies: ${step.id}`);
    if (new Set(step.dependsOn).size !== step.dependsOn.length) {
      throw new Error(`duplicate dependency: ${step.id}`);
    }
    byId.set(step.id, step);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  function visit(id: string): void {
    const step = byId.get(id);
    if (!step) throw new Error(`unknown step: ${id}`);
    if (visiting.has(id)) throw new Error(`dependency cycle: ${id}`);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dep of step.dependsOn) visit(dep);
    visiting.delete(id);
    visited.add(id);
  }
  for (const step of plan.steps) visit(step.id);
  // The approval covers execution order. Never silently sort the reviewed list.
  const earlier = new Set<string>();
  for (const step of plan.steps) {
    if (step.dependsOn.some((dep: string) => !earlier.has(dep))) throw new Error(`invalid order: ${step.id}`);
    earlier.add(step.id);
  }
}

export function computePlanDigest(plan: Plan): string {
  checkOrder(plan);
  // Interfaces lack a JSON index signature. The canonicalizer validates every
  // field at runtime, including capabilities outside the per-action digest.
  const payload = canonicalizeJson({
    plan: plan as unknown as JsonValue,
    actions: plan.steps.map(step => computeActionDigest(step.contract, step.action)),
  });
  return "sha256:" + createHash("sha256").update(payload).digest("hex");
}
