import type { ReversibilityClass } from "../contracts/types.js";

export type FaultType =
  | "timeout_before_send"
  | "timeout_after_commit"
  | "duplicate_delivery"
  | "stale_external_state"
  | "partial_failure_irreversible"
  | "rate_limit_partial_batch";

export type DurableScenarioState =
  | "failed_retryable"
  | "ambiguous"
  | "rejected_stale_precondition"
  | "awaiting_human"
  | "compensated";

export interface PartialFailureScenario {
  readonly id: string;
  readonly title: string;
  readonly operationId: string;
  readonly reversibility: ReversibilityClass;
  readonly faultType: FaultType;
  readonly knownState: readonly string[];
  readonly unknownState: readonly string[];
  readonly durableState: DurableScenarioState;
  readonly requiresReconciliation: boolean;
  readonly automaticRollbackClaimed: boolean;
  readonly safeNextActions: readonly string[];
  readonly forbiddenActions: readonly string[];
}

export interface PartialFailureScenarioPack {
  readonly schemaVersion: 1;
  readonly scenarios: readonly PartialFailureScenario[];
}

export interface ScenarioValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
}
