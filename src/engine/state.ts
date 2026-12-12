export type State =
  | "pending"     // No attempt yet.
  | "sending"     // Intent logged before submission. Check with provider on restart.
  | "ambiguous"   // Submission may have landed.
  | "waiting"     // A person must verify the outcome.
  | "committed"   // Receipt or affirmative provider lookup recorded.
  | "failed"      // Attempt ended without committing. A retry gets its own attempt.
  | "compensated"; // A separate recovery operation succeeded.

export type Evidence =
  | { readonly kind: "receipt"; readonly ref: string }
  | { readonly kind: "reconcile"; readonly ref: string; readonly result: "applied" | "absent" }
  | null;

export interface Move {
  readonly state: State;
  readonly evidence: Evidence;
}

const allowed: Record<State, readonly State[]> = {
  pending: ["sending", "failed"],
  sending: ["committed", "ambiguous", "failed"],
  ambiguous: ["committed", "failed", "waiting"],
  waiting: ["committed", "failed"],
  committed: ["compensated"],
  failed: [],
  compensated: [],
};

export class InvalidTransition extends Error {
  override readonly name = "InvalidTransition";
}

export function transition(from: State, { state, evidence }: Move): State {
  const invalid = () => new InvalidTransition(`Cannot move from ${from} to ${state} with this evidence`);
  if (!Object.hasOwn(allowed, from) || !allowed[from].includes(state)) throw invalid();
  const success = state === "committed" || state === "compensated";
  if (success && evidence === null) throw invalid();
  if (evidence !== null) {
    if (typeof evidence?.ref !== "string" || !evidence.ref.trim()) throw invalid();
    if (evidence.kind === "reconcile") {
      if (!["applied", "absent"].includes(evidence.result)) throw invalid();
      if (success && evidence.result !== "applied") throw invalid();
      if (state === "failed" && evidence.result !== "absent") throw invalid();
    } else if (evidence.kind !== "receipt") throw invalid();
  }
  if ((from === "ambiguous" || from === "waiting") && state !== "waiting" &&
      evidence?.kind !== "reconcile") throw invalid();
  return state;
}
