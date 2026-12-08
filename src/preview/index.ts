import { createHash } from "node:crypto";
import {
  canonicalizeJson,
  computeActionDigest,
  validateOperationContract,
  verifyApproval,
  type ApprovalRejectionReason,
  type ApprovalToken,
  type OperationContract,
  type ProposedAction,
  type ReversibilityClass,
} from "../contracts/index.js";

export interface PlannedStep {
  readonly stepId: string;
  readonly contract: OperationContract;
  readonly action: ProposedAction;
  readonly dependsOn: readonly string[];
}

export interface PreviewStep {
  readonly stepId: string;
  readonly operationId: string;
  readonly service: string;
  readonly targetRecord: string;
  readonly mutatesState: boolean;
  readonly reversibility: ReversibilityClass;
  readonly requiredPermissions: readonly string[];
  readonly reconcileStrategy: OperationContract["phases"]["reconcile"]["strategy"];
  readonly compensationSummary: string;
  readonly dependsOn: readonly string[];
  readonly args: ProposedAction["args"];
  readonly preconditions: ProposedAction["preconditions"];
  readonly actionDigest: string;
}

export interface ChangePreview {
  readonly planId: string;
  readonly planDigest: string;
  readonly steps: readonly PreviewStep[];
  readonly affectedRecords: readonly string[];
  readonly allRequiredPermissions: readonly string[];
  readonly hasIrreversibleSteps: boolean;
}

export function buildChangePreview(input: {
  readonly planId: string;
  readonly steps: readonly PlannedStep[];
}): ChangePreview {
  if (input.planId.trim().length === 0) {
    throw new Error("planId must be non-empty");
  }
  if (input.steps.length === 0) {
    throw new Error("Change preview requires at least one planned step");
  }

  const seenSteps = new Set<string>();
  const previewSteps: PreviewStep[] = [];
  const affectedRecords = new Set<string>();
  const allPermissions = new Set<string>();
  let hasIrreversibleSteps = false;

  for (const step of input.steps) {
    if (step.stepId.trim().length === 0) {
      throw new Error("Every planned step must have a non-empty stepId");
    }
    if (seenSteps.has(step.stepId)) {
      throw new Error(`Duplicate stepId "${step.stepId}" in plan`);
    }
    for (const dep of step.dependsOn) {
      if (!seenSteps.has(dep)) {
        throw new Error(
          `Step "${step.stepId}" depends on "${dep}", which has not appeared earlier in the plan`,
        );
      }
    }
    const validation = validateOperationContract(step.contract);
    if (!validation.valid) {
      throw new Error(
        `Invalid contract "${step.contract.id}" in step "${step.stepId}": ${validation.errors.join("; ")}`,
      );
    }
    if (step.action.operationId !== step.contract.id) {
      throw new Error(
        `Step "${step.stepId}" action operationId "${step.action.operationId}" does not match contract "${step.contract.id}"`,
      );
    }
    if (step.action.target.service !== step.contract.service) {
      throw new Error(
        `Step "${step.stepId}" target.service "${step.action.target.service}" does not match contract service "${step.contract.service}"`,
      );
    }

    const targetRecord = `${step.action.target.service}:${step.action.target.resourceType}:${step.action.target.resourceId}`;
    const mutatesState = step.contract.phases.commit.supported;
    if (mutatesState) {
      affectedRecords.add(targetRecord);
    }
    if (step.contract.reversibility === "irreversible") {
      hasIrreversibleSteps = true;
    }
    for (const perm of step.contract.requiredPermissions) {
      allPermissions.add(perm);
    }

    const actionDigest = computeActionDigest(step.contract, step.action);
    previewSteps.push({
      stepId: step.stepId,
      operationId: step.contract.id,
      service: step.contract.service,
      targetRecord,
      mutatesState,
      reversibility: step.contract.reversibility,
      requiredPermissions: [...step.contract.requiredPermissions],
      reconcileStrategy: step.contract.phases.reconcile.strategy,
      compensationSummary: step.contract.phases.compensate.supported
        ? step.contract.phases.compensate.description
        : "Not compensatable (cannot be rolled back)",
      dependsOn: [...step.dependsOn],
      args: step.action.args,
      preconditions: step.action.preconditions,
      actionDigest,
    });
    seenSteps.add(step.stepId);
  }

  const planCanonical = canonicalizeJson({
    planId: input.planId,
    steps: previewSteps.map((s) => ({
      stepId: s.stepId,
      dependsOn: [...s.dependsOn],
      actionDigest: s.actionDigest,
    })),
  });
  const planDigest = `sha256:${createHash("sha256").update(planCanonical, "utf8").digest("hex")}`;

  return {
    planId: input.planId,
    planDigest,
    steps: previewSteps,
    affectedRecords: [...affectedRecords],
    allRequiredPermissions: [...allPermissions].sort(),
    hasIrreversibleSteps,
  };
}

export function renderChangePreviewMarkdown(preview: ChangePreview): string {
  const lines: string[] = [
    `# Change Preview: ${preview.planId}`,
    "",
    `- **Plan digest:** \`${preview.planDigest}\``,
    `- **Required permissions:** ${preview.allRequiredPermissions.map((p) => `\`${p}\``).join(", ")}`,
    `- **Affected records (writes):** ${preview.affectedRecords.length > 0 ? preview.affectedRecords.map((r) => `\`${r}\``).join(", ") : "None (read-only)"}`,
  ];

  if (preview.hasIrreversibleSteps) {
    lines.push(
      `- **WARNING:** Plan includes **IRREVERSIBLE** steps that cannot be rolled back once committed.`,
    );
  }

  lines.push("", "## Steps", "");
  for (const step of preview.steps) {
    const revBadge =
      step.reversibility === "irreversible"
        ? "IRREVERSIBLE"
        : step.reversibility;
    lines.push(`### ${step.stepId} — \`${step.operationId}\` (${revBadge})`);
    lines.push(`- **Target:** \`${step.targetRecord}\``);
    lines.push(`- **Mode:** ${step.mutatesState ? "Write (approval required)" : "Read-only"}`);
    lines.push(`- **Permissions:** ${step.requiredPermissions.map((p) => `\`${p}\``).join(", ")}`);
    lines.push(`- **Depends on:** ${step.dependsOn.length > 0 ? step.dependsOn.join(", ") : "None"}`);
    lines.push(`- **Reconcile:** \`${step.reconcileStrategy}\``);
    lines.push(`- **Compensation:** ${step.compensationSummary}`);
    lines.push(`- **Args:** \`${canonicalizeJson(step.args)}\``);
    lines.push(`- **Preconditions:** \`${canonicalizeJson(step.preconditions)}\``);
    lines.push(`- **Approval digest:** \`${step.actionDigest}\``);
    lines.push("");
  }

  return lines.join("\n");
}

export interface StepApprovalFailure {
  readonly stepId: string;
  readonly reason: ApprovalRejectionReason | "missing_approval";
  readonly message: string;
}

export interface PlanApprovalVerificationResult {
  readonly valid: boolean;
  readonly failures: readonly StepApprovalFailure[];
}

export function verifyPlanApprovals(input: {
  readonly steps: readonly PlannedStep[];
  readonly approvals: Readonly<Record<string, ApprovalToken | undefined>>;
  readonly now: string;
}): PlanApprovalVerificationResult {
  const failures: StepApprovalFailure[] = [];

  for (const step of input.steps) {
    if (!step.contract.phases.commit.supported) {
      continue;
    }
    const approval = input.approvals[step.stepId];
    if (!approval) {
      failures.push({
        stepId: step.stepId,
        reason: "missing_approval",
        message: `Mutating step "${step.stepId}" (${step.contract.id}) has no approval token`,
      });
      continue;
    }
    const check = verifyApproval({
      contract: step.contract,
      action: step.action,
      approval,
      now: input.now,
    });
    if (!check.valid) {
      failures.push({
        stepId: step.stepId,
        reason: check.reason,
        message: check.message,
      });
    }
  }

  return {
    valid: failures.length === 0,
    failures,
  };
}
