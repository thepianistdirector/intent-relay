import { randomUUID } from "node:crypto";
import { computeActionDigest } from "./digest.js";
import type {
  ApprovalToken,
  ApprovalVerificationResult,
  ContractValidationResult,
  OperationContract,
  ProposedAction,
} from "./types.js";

const VALID_REVERSIBILITY = new Set(["reversible", "compensatable", "irreversible"]);
const VALID_IDEMPOTENCY = new Set(["provider_key", "naturally_idempotent", "none"]);
const VALID_RECONCILE_STRATEGIES = new Set([
  "query_by_idempotency_key",
  "query_by_resource_state",
  "manual_operator_check",
]);

export function validateOperationContract(contract: OperationContract): ContractValidationResult {
  const errors: string[] = [];

  if (contract.id.trim().length === 0) {
    errors.push("Contract id must be non-empty");
  }
  if (contract.version.trim().length === 0) {
    errors.push("Contract version must be non-empty");
  }
  if (contract.service.trim().length === 0) {
    errors.push("Contract service must be non-empty");
  }
  if (contract.description.trim().length === 0) {
    errors.push("Contract description must be non-empty");
  }
  if (contract.recoveryGuidance.trim().length === 0) {
    errors.push("Contract recoveryGuidance must be non-empty");
  }

  if (
    contract.requiredPermissions.length === 0 ||
    contract.requiredPermissions.some((p) => p.trim().length === 0)
  ) {
    errors.push("Contract must declare at least one non-empty permission scope");
  }
  if (contract.requiredPreconditions.some((k) => k.trim().length === 0)) {
    errors.push("Contract requiredPreconditions entries must be non-empty strings");
  }

  if (!VALID_REVERSIBILITY.has(contract.reversibility)) {
    errors.push(`Invalid reversibility class: ${String(contract.reversibility)}`);
  }
  if (!VALID_IDEMPOTENCY.has(contract.idempotency)) {
    errors.push(`Invalid idempotency support: ${String(contract.idempotency)}`);
  }

  const { read, prepare, commit, reconcile, compensate } = contract.phases;

  if (!read.supported && !commit.supported) {
    errors.push("Contract must support at least read or commit");
  }

  if (commit.supported) {
    if (contract.reversibility === "irreversible" && compensate.supported) {
      errors.push("Irreversible operations cannot claim compensate.supported = true");
    }
    if (
      (contract.reversibility === "reversible" || contract.reversibility === "compensatable") &&
      !compensate.supported
    ) {
      errors.push(
        `Mutating ${contract.reversibility} operations must declare compensate.supported = true`,
      );
    }
    if (compensate.supported && compensate.description.trim().length === 0) {
      errors.push("Supported compensation phase must describe how compensation works");
    }
    if (reconcile.description.trim().length === 0) {
      errors.push("Commit-capable operations must document reconcile behavior");
    }
    if (!VALID_RECONCILE_STRATEGIES.has(reconcile.strategy)) {
      errors.push(`Invalid reconcile strategy: ${String(reconcile.strategy)}`);
    }
    if (!reconcile.supported && reconcile.strategy !== "manual_operator_check") {
      errors.push("Unsupported reconcile phase must use manual_operator_check strategy");
    }
  } else {
    if (contract.reversibility !== "reversible") {
      errors.push("Read-only operations (commit.supported = false) must be marked reversible");
    }
    if (compensate.supported) {
      errors.push("Read-only operations (commit.supported = false) cannot declare compensate.supported = true");
    }
    if (prepare.supported && prepare.description.trim().length === 0) {
      errors.push("Supported prepare phase must include a description");
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function findMissingPreconditions(
  contract: OperationContract,
  action: ProposedAction,
): readonly string[] {
  return contract.requiredPreconditions.filter(
    (key) =>
      !Object.prototype.propertyIsEnumerable.call(action.preconditions, key) ||
      action.preconditions[key] === undefined,
  );
}

export interface CreateApprovalInput {
  readonly contract: OperationContract;
  readonly action: ProposedAction;
  readonly approvedBy: string;
  readonly approvedAt: string;
  readonly expiresAt: string;
  readonly grantedPermissions: readonly string[];
  readonly approvalId?: string;
}

export function createApproval(input: CreateApprovalInput): ApprovalToken {
  const contractCheck = validateOperationContract(input.contract);
  if (!contractCheck.valid) {
    throw new Error(`Invalid operation contract: ${contractCheck.errors.join("; ")}`);
  }
  if (input.action.operationId !== input.contract.id) {
    throw new Error(
      `Action operationId "${input.action.operationId}" does not match contract "${input.contract.id}"`,
    );
  }
  if (input.action.target.service !== input.contract.service) {
    throw new Error(
      `Action target.service "${input.action.target.service}" does not match contract service "${input.contract.service}"`,
    );
  }
  if (
    input.action.target.resourceType.trim().length === 0 ||
    input.action.target.resourceId.trim().length === 0
  ) {
    throw new Error("Action target resourceType and resourceId must be non-empty");
  }
  if (input.approvedBy.trim().length === 0) {
    throw new Error("approvedBy must be non-empty");
  }

  const approvedMs = Date.parse(input.approvedAt);
  const expiresMs = Date.parse(input.expiresAt);
  if (!Number.isFinite(approvedMs) || !Number.isFinite(expiresMs)) {
    throw new Error("approvedAt and expiresAt must be valid ISO-8601 timestamps");
  }
  if (expiresMs <= approvedMs) {
    throw new Error("expiresAt must be strictly after approvedAt");
  }

  const granted = new Set(input.grantedPermissions);
  const missing = input.contract.requiredPermissions.filter((perm) => !granted.has(perm));
  if (missing.length > 0) {
    throw new Error(`Cannot grant approval missing required permissions: ${missing.join(", ")}`);
  }
  const missingPreconditions = findMissingPreconditions(input.contract, input.action);
  if (missingPreconditions.length > 0) {
    throw new Error(
      `Cannot grant approval missing required preconditions: ${missingPreconditions.join(", ")}`,
    );
  }

  const digest = computeActionDigest(input.contract, input.action);

  return {
    approvalId: input.approvalId ?? `apr_${randomUUID()}`,
    operationId: input.contract.id,
    digest,
    approvedBy: input.approvedBy,
    approvedAt: input.approvedAt,
    expiresAt: input.expiresAt,
    grantedPermissions: [...input.grantedPermissions],
    snapshot: structuredClone({
      operationId: input.action.operationId,
      contractVersion: input.contract.version,
      reversibility: input.contract.reversibility,
      requiredPermissions: [...input.contract.requiredPermissions],
      target: input.action.target,
      args: input.action.args,
      preconditions: input.action.preconditions,
    }),
  };
}

export interface VerifyApprovalInput {
  readonly contract: OperationContract;
  readonly action: ProposedAction;
  readonly approval: ApprovalToken;
  readonly now: string;
}

/**
 * Verify that an approval token matches the contract and proposed action.
 * Callers must load `approval` from a trusted relay store rather than accepting
 * untrusted token objects directly from an agent.
 */
export function verifyApproval(input: VerifyApprovalInput): ApprovalVerificationResult {
  const contractCheck = validateOperationContract(input.contract);
  if (!contractCheck.valid) {
    return {
      valid: false,
      reason: "invalid_contract",
      message: `Contract validation failed: ${contractCheck.errors.join("; ")}`,
    };
  }

  if (
    input.action.operationId !== input.contract.id ||
    input.approval.operationId !== input.contract.id
  ) {
    return {
      valid: false,
      reason: "operation_mismatch",
      message: `Operation mismatch between contract (${input.contract.id}), action (${input.action.operationId}), and approval (${input.approval.operationId})`,
    };
  }

  const nowMs = Date.parse(input.now);
  const approvedMs = Date.parse(input.approval.approvedAt);
  const expiresMs = Date.parse(input.approval.expiresAt);
  if (!Number.isFinite(nowMs) || !Number.isFinite(approvedMs) || !Number.isFinite(expiresMs)) {
    return {
      valid: false,
      reason: "invalid_timestamp",
      message: "Approval or verification timestamp is not a valid ISO-8601 date",
    };
  }
  if (nowMs < approvedMs || nowMs > expiresMs) {
    return {
      valid: false,
      reason: "approval_expired",
      message: `Approval ${input.approval.approvalId} is outside its valid window (${input.approval.approvedAt}..${input.approval.expiresAt}) at ${input.now}`,
    };
  }

  const granted = new Set(input.approval.grantedPermissions);
  const missingPermissions = input.contract.requiredPermissions.filter((perm) => !granted.has(perm));
  if (missingPermissions.length > 0) {
    return {
      valid: false,
      reason: "missing_permissions",
      message: `Approval lacks required permissions: ${missingPermissions.join(", ")}`,
      missingPermissions,
    };
  }

  const missingPreconditions = findMissingPreconditions(input.contract, input.action);
  if (missingPreconditions.length > 0) {
    return {
      valid: false,
      reason: "missing_preconditions",
      message: `Action lacks required preconditions: ${missingPreconditions.join(", ")}`,
      missingPreconditions,
    };
  }

  const actualDigest = computeActionDigest(input.contract, input.action);
  if (actualDigest !== input.approval.digest) {
    return {
      valid: false,
      reason: "digest_mismatch",
      message: "Proposed action arguments, target, or preconditions no longer match the approved digest",
      expectedDigest: input.approval.digest,
      actualDigest,
    };
  }

  return {
    valid: true,
    digest: actualDigest,
  };
}
