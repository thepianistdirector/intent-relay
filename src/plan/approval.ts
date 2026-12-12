import {
  canonicalizeJson, createApproval, verifyApproval,
  type ApprovalRejectionReason, type ApprovalToken, type CreateApprovalInput,
} from "../contracts/index.js";
import { computePlanDigest, type Plan, type PlanStep } from "./plan.js";

export interface PlanApproval {
  readonly digest: string;
  readonly steps: readonly { readonly id: string; readonly dependsOn: readonly string[]; readonly token: ApprovalToken }[];
}

type Decision = Omit<CreateApprovalInput, "action" | "contract" | "approvalId">;

export function approvePlan(plan: Plan, decision: Decision): PlanApproval {
  const digest = computePlanDigest(plan);
  const steps = plan.steps.map(({ id, contract, action, dependsOn }) => ({
    id, dependsOn: [...dependsOn], token: createApproval({ ...decision, contract, action,
      grantedPermissions: contract.requiredPermissions.filter(p => decision.grantedPermissions.includes(p)) }),
  }));
  return { digest, steps };
}

type Reason = ApprovalRejectionReason | "arguments" | "preconditions" | "target"
  | "dependencies" | "plan_changed" | "invalid_plan" | "step_changed";
interface Issue {
  readonly stepId: string | null;
  readonly reason: Reason;
}

function describeChange({ action }: PlanStep, { snapshot }: ApprovalToken): Reason {
  if (canonicalizeJson(action.args) !== canonicalizeJson(snapshot.args)) return "arguments";
  if (canonicalizeJson({ ...action.target }) !== canonicalizeJson({ ...snapshot.target })) return "target";
  if (canonicalizeJson(action.preconditions) !== canonicalizeJson(snapshot.preconditions)) return "preconditions";
  return "digest_mismatch";
}

/** Load the approval from trusted storage. A digest does not authenticate its issuer. */
export function verifyPlanApproval(plan: Plan, approval: PlanApproval, now: string):
  | { valid: true; digest: string }
  | { valid: false; issues: readonly Issue[] } {
  const issues: Issue[] = [];
  try {
    const digest = computePlanDigest(plan);
    for (let i = 0; i < Math.max(plan.steps.length, approval.steps.length); i++) {
      const step = plan.steps[i];
      const entry = approval.steps[i];
      if (!step || !entry || step.id !== entry.id) {
        issues.push({ stepId: step?.id ?? entry?.id ?? null, reason: "step_changed" });
        continue;
      }
      if (canonicalizeJson([...step.dependsOn]) !== canonicalizeJson([...entry.dependsOn])) {
        issues.push({ stepId: step.id, reason: "dependencies" });
      }
      const result = verifyApproval({
        action: step.action, contract: step.contract, approval: entry.token, now,
      });
      if (!result.valid) {
        const reason = result.reason === "digest_mismatch" ? describeChange(step, entry.token) : result.reason;
        issues.push({ stepId: step.id, reason });
      }
    }
    if (digest !== approval.digest && !issues.length) issues.push({ stepId: null, reason: "plan_changed" });
    return issues.length ? { valid: false, issues } : { valid: true, digest };
  } catch {
    return { valid: false, issues: [{ stepId: null, reason: "invalid_plan" }] };
  }
}
