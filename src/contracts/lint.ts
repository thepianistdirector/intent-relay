import type { OperationContract } from "./types.js";

export interface Finding {
  rule: "missing_reconcile" | "missing_recovery" | "missing_compensation"
    | "missing_preconditions" | "broad_permission";
  severity: "error";
  message: string;
  fix: string;
}

// Explicit minimum scopes for the bundled operations. Unknown operations can
// only be checked for obviously broad grants without a provider policy.
const minimum = new Map([
  ["inventory.check_stock", "inventory:read"],
  ["reservation.hold_units", "inventory:reserve"],
  ["order.create_draft", "orders:draft:write"],
  ["supplier.dispatch_email", "supplier:notify:send"],
  ["notification.post_slack", "slack:notify:send"],
]);

/** Static guidance for authors. Runtime validation and provider checks remain necessary. */
export function lintContract(contract: OperationContract): Finding[] {
  const findings: Finding[] = [];
  function error(rule: Finding["rule"], message: string, fix: string) {
    findings.push({ rule, severity: "error", message, fix });
  }
  const scope = minimum.get(contract.id);
  const broad = contract.requiredPermissions.filter(grant =>
    grant.includes("*") || /(^|[:./])(admin|all|root|owner)($|[:./])/i.test(grant) ||
    (scope !== undefined && grant !== scope));
  if (broad.length) {
    error("broad_permission", `requiredPermissions includes excessive grants: ${broad.join(", ")}.`,
      scope ? `Request only ${scope}.` : "Replace wildcard or administrator grants with the specific resource and action.");
  }
  if (!contract.phases.commit.supported) return findings;

  const { reconcile, compensate } = contract.phases;
  const manual = reconcile.strategy === "manual_operator_check";
  const lookup = reconcile.supported && (reconcile.strategy === "query_by_idempotency_key" ||
    reconcile.strategy === "query_by_resource_state");
  if (contract.idempotency === "none" && (!(manual || lookup) || !reconcile.description.trim())) {
    error("missing_reconcile", "phases.reconcile leaves a lost write reply unresolved.",
      "Document a supported lookup or name the manual check an operator must perform before retrying.");
  }
  // A parenthetical does not end a prohibition. Keep separate retry warnings
  // from negating an affirmative instruction to involve an operator.
  const guidance = contract.recoveryGuidance
    .replace(/\b(never|not|don't|without|avoid|skip|no)\s*,[^,;.!?\n]+,\s*/gi, "$1 ")
    .replace(/\b(never|do not|don't)\s+(retry|resend)\s+without\s+(human|operator|manual)\s+review\b/gi, "");
  const directsReview = /\b(ask|require|pause for|escalate to|contact|notify|seek|request|await)\b[^.!?;,\n]{0,45}\b(human|person|operator|manual review)\b/i;
  const skipsReview = /\b(no|without|skip|avoid|never|not|don't)\b[^.!?;,\n]{0,45}\b(human|person|operator|manual|review)\b|\breview (?:is )?(?:unnecessary|optional|not required)\b/i;
  if (contract.reversibility === "irreversible" && (!directsReview.test(guidance) || skipsReview.test(guidance))) {
    error("missing_recovery", "recoveryGuidance lacks a human recovery instruction.",
      "Name the operator, the record to inspect and how to handle an irreversible effect.");
  }
  if (contract.reversibility === "compensatable" && (!compensate.supported || !compensate.description.trim())) {
    error("missing_compensation", "phases.compensate lacks a supported recovery operation.",
      "Describe how to void the record or change the reversibility class if undo is unavailable.");
  }
  if (!contract.requiredPreconditions.some(key => key.trim())) {
    error("missing_preconditions", "requiredPreconditions is empty for a write.",
      "Declare a required fact such as the stock version and check it again before writing.");
  }
  return findings;
}
