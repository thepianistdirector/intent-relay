import type { PartialFailureScenarioPack, ScenarioValidationResult } from "./types.js";

const VALID_REVERSIBILITY = new Set(["reversible", "compensatable", "irreversible"]);
const VALID_FAULTS = new Set([
  "timeout_before_send",
  "timeout_after_commit",
  "duplicate_delivery",
  "stale_external_state",
  "partial_failure_irreversible",
  "rate_limit_partial_batch",
]);
const VALID_DURABLE_STATES = new Set([
  "failed_retryable",
  "ambiguous",
  "rejected_stale_precondition",
  "awaiting_human",
  "compensated",
]);

function checkNonEmptyStringArray(arr: unknown, label: string, errors: string[]): void {
  if (!Array.isArray(arr) || arr.length === 0) {
    errors.push(`${label} must be a non-empty array`);
    return;
  }
  if (arr.some((item) => typeof item !== "string" || item.trim().length === 0)) {
    errors.push(`${label} entries must be non-empty strings`);
  }
}

export function validateScenarioPack(pack: PartialFailureScenarioPack): ScenarioValidationResult {
  const errors: string[] = [];

  if (pack.schemaVersion !== 1) {
    errors.push(`Unsupported schemaVersion: ${String(pack.schemaVersion)}`);
  }
  if (!Array.isArray(pack.scenarios) || pack.scenarios.length === 0) {
    return { valid: false, errors: [...errors, "Scenario pack must contain at least one scenario"] };
  }

  const seenIds = new Set<string>();
  let hasReconcileWithoutRollback = false;

  for (const [idx, s] of pack.scenarios.entries()) {
    if (!s || typeof s !== "object") {
      errors.push(`scenarios[${idx}]: scenario entry must be an object`);
      continue;
    }
    const prefix = `scenarios[${idx}] (${typeof s.id === "string" && s.id.trim() ? s.id : "unnamed"})`;

    if (typeof s.id !== "string" || s.id.trim().length === 0) {
      errors.push(`${prefix}: id must be non-empty`);
    } else if (seenIds.has(s.id)) {
      errors.push(`${prefix}: duplicate scenario id "${s.id}"`);
    } else {
      seenIds.add(s.id);
    }

    if (typeof s.title !== "string" || s.title.trim().length === 0) {
      errors.push(`${prefix}: title must be non-empty`);
    }
    if (typeof s.operationId !== "string" || s.operationId.trim().length === 0) {
      errors.push(`${prefix}: operationId must be non-empty`);
    }
    if (!VALID_REVERSIBILITY.has(s.reversibility)) {
      errors.push(`${prefix}: invalid reversibility "${String(s.reversibility)}"`);
    }
    if (!VALID_FAULTS.has(s.faultType)) {
      errors.push(`${prefix}: invalid faultType "${String(s.faultType)}"`);
    }
    if (!VALID_DURABLE_STATES.has(s.durableState)) {
      errors.push(`${prefix}: invalid durableState "${String(s.durableState)}"`);
    }
    if (typeof s.requiresReconciliation !== "boolean") {
      errors.push(`${prefix}: requiresReconciliation must be a boolean`);
    }
    if (typeof s.automaticRollbackClaimed !== "boolean") {
      errors.push(`${prefix}: automaticRollbackClaimed must be a boolean`);
    }

    checkNonEmptyStringArray(s.knownState, `${prefix}.knownState`, errors);
    checkNonEmptyStringArray(s.unknownState, `${prefix}.unknownState`, errors);
    checkNonEmptyStringArray(s.safeNextActions, `${prefix}.safeNextActions`, errors);
    checkNonEmptyStringArray(s.forbiddenActions, `${prefix}.forbiddenActions`, errors);

    if (s.durableState === "ambiguous") {
      if (!s.requiresReconciliation) {
        errors.push(`${prefix}: ambiguous durable state must set requiresReconciliation = true`);
      }
      if (s.automaticRollbackClaimed) {
        errors.push(`${prefix}: ambiguous durable state cannot claim automaticRollbackClaimed = true`);
      }
    }

    if (s.reversibility === "irreversible" && s.automaticRollbackClaimed) {
      errors.push(`${prefix}: irreversible operation cannot claim automaticRollbackClaimed = true`);
    }

    if (s.requiresReconciliation && !s.automaticRollbackClaimed) {
      hasReconcileWithoutRollback = true;
    }
  }

  if (!hasReconcileWithoutRollback) {
    errors.push(
      "Scenario pack must include at least one scenario requiring reconciliation rather than automatic rollback",
    );
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
