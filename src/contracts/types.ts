export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonArray;
export type JsonObject = { readonly [key: string]: JsonValue };
export type JsonArray = readonly JsonValue[];

export type ReversibilityClass = "reversible" | "compensatable" | "irreversible";

export type IdempotencySupport = "provider_key" | "naturally_idempotent" | "none";

export interface PhaseSupport {
  readonly supported: boolean;
  readonly description: string;
}

export interface ReconcilePhaseSpec extends PhaseSupport {
  readonly strategy: "query_by_idempotency_key" | "query_by_resource_state" | "manual_operator_check";
}

export interface OperationPhases {
  readonly read: PhaseSupport;
  readonly prepare: PhaseSupport;
  readonly commit: PhaseSupport;
  readonly reconcile: ReconcilePhaseSpec;
  readonly compensate: PhaseSupport;
}

export interface OperationContract {
  readonly id: string;
  readonly version: string;
  readonly service: string;
  readonly description: string;
  readonly requiredPermissions: readonly string[];
  readonly requiredPreconditions: readonly string[];
  readonly reversibility: ReversibilityClass;
  readonly idempotency: IdempotencySupport;
  readonly phases: OperationPhases;
  readonly recoveryGuidance: string;
}

export interface ActionTarget {
  readonly service: string;
  readonly resourceType: string;
  readonly resourceId: string;
}

export interface ProposedAction {
  readonly operationId: string;
  readonly target: ActionTarget;
  readonly args: JsonObject;
  readonly preconditions: JsonObject;
}

export interface ApprovalSnapshot {
  readonly operationId: string;
  readonly contractVersion: string;
  readonly reversibility: ReversibilityClass;
  readonly requiredPermissions: readonly string[];
  readonly target: ActionTarget;
  readonly args: JsonObject;
  readonly preconditions: JsonObject;
}

export interface ApprovalToken {
  readonly approvalId: string;
  readonly operationId: string;
  readonly digest: string;
  readonly approvedBy: string;
  readonly approvedAt: string;
  readonly expiresAt: string;
  readonly grantedPermissions: readonly string[];
  readonly snapshot: ApprovalSnapshot;
}

export interface ContractValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
}

export type ApprovalRejectionReason =
  | "invalid_contract"
  | "operation_mismatch"
  | "invalid_timestamp"
  | "approval_expired"
  | "missing_permissions"
  | "missing_preconditions"
  | "digest_mismatch";

export type ApprovalVerificationResult =
  | {
      readonly valid: true;
      readonly digest: string;
    }
  | {
      readonly valid: false;
      readonly reason: ApprovalRejectionReason;
      readonly message: string;
      readonly expectedDigest?: string;
      readonly actualDigest?: string;
      readonly missingPermissions?: readonly string[];
      readonly missingPreconditions?: readonly string[];
    };
