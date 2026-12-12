import { validateOperationContract, type ProposedAction, type OperationContract } from "../contracts/index.js";

export type Remedy = "outside" | "cut" | "requested" | "released";

export const releaseRequest: OperationContract = {
  id: "inventory.request_release", service: "inventory", version: "1",
  description: "Ask the fictional provider to release H42 without inferring the result.",
  requiredPermissions: ["inventory:release"], requiredPreconditions: ["hold", "cut"],
  reversibility: "irreversible", idempotency: "provider_key",
  phases: {
    read: { supported: true, description: "Look up release receipt R42." },
    prepare: { supported: true, description: "Show scope and outstanding workshop work." },
    commit: { supported: true, description: "Record the request. It cannot be unsent." },
    reconcile: { supported: true, strategy: "query_by_idempotency_key", description: "Check R42." },
    compensate: { supported: false, description: "No automatic reversal." },
  },
  recoveryGuidance: "Ask a human operator to check R42 and contact the workshop through an authorized route.",
};

export function releaseAction(order: string): ProposedAction {
  if (!validateOperationContract(releaseRequest).valid) throw new Error("Invalid release contract");
  return {
    operationId: releaseRequest.id,
    target: { service: "inventory", resourceType: "hold", resourceId: "H42" },
    args: { order, request: "R42" }, preconditions: { hold: "H42", cut: "C42" },
  };
}

export function remedyText(remedy: Remedy): string {
  if (remedy === "outside") {
    return "Outside release activity on H42. Stop and ask an operator to verify R42 before treating the hold as active.";
  }
  const status = {
    cut: "Supplier unavailable. H42 is still held. Review a local release request with inventory:release. Approve it separately before requesting R42.",
    requested: "Release requested. H42 release unconfirmed. Check R42 before any further action.",
    released: "H42 release confirmed by R42. The supplier draft stays stopped.",
  };
  return status[remedy] + " Workshop cut C42 remains irreversible. Ask an operator to review the cost and appeal options.";
}
