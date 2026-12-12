import { expect, it } from "vitest";
import { transition, InvalidTransition, type State } from "../../src/engine/state.js";

const legal: Record<State, State[]> = {
  pending: ["sending", "failed"],
  sending: ["committed", "ambiguous", "failed"],
  ambiguous: ["committed", "failed", "waiting"],
  waiting: ["committed", "failed"],
  committed: ["compensated"],
  failed: [],
  compensated: [],
};

it("checks every edge including self-loops", () => {
  const states = Object.keys(legal) as State[];
  for (const from of states) {
    for (const to of states) {
      const move = () => transition(from, {
        state: to, evidence: ["sending", "ambiguous", "waiting"].includes(to)
          ? null : { kind: "reconcile", result: to === "failed" ? "absent" : "applied", ref: "H42" },
      });
      if (legal[from].includes(to)) expect(move()).toBe(to);
      else expect(move).toThrow(InvalidTransition);
    }
  }
});

it("requires a matching reconciliation answer for uncertain outcomes", () => {
  for (const state of ["committed", "failed"] as const) {
    expect(() => transition("ambiguous", { state, evidence: null })).toThrow(InvalidTransition);
    expect(() => transition("waiting", { state, evidence: {
      kind: "reconcile", ref: "lookup", result: state === "failed" ? "applied" : "absent",
    } })).toThrow(InvalidTransition);
  }
});
