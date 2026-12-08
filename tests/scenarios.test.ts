import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  loadScenarioPack,
  validateScenarioPack,
  type PartialFailureScenarioPack,
} from "../src/scenarios/index.js";

const PACK_PATH = resolve(process.cwd(), "scenarios/partial-failure-pack.json");

describe("W1-T2 partial-failure scenario pack", () => {
  it("loads and validates the repository partial-failure scenario pack", () => {
    const pack = loadScenarioPack(PACK_PATH);
    const result = validateScenarioPack(pack);
    expect(result.valid, result.errors.join("; ")).toBe(true);
    expect(pack.scenarios.length).toBeGreaterThanOrEqual(5);

    for (const scenario of pack.scenarios) {
      expect(scenario.knownState.length).toBeGreaterThan(0);
      expect(scenario.unknownState.length).toBeGreaterThan(0);
      expect(scenario.safeNextActions.length).toBeGreaterThan(0);
    }

    const reconcileScenarios = pack.scenarios.filter(
      (s) => s.requiresReconciliation && !s.automaticRollbackClaimed,
    );
    expect(reconcileScenarios.length).toBeGreaterThanOrEqual(1);
  });

  it("rejects an ambiguous scenario that claims automatic rollback instead of reconciliation", () => {
    const badPack: PartialFailureScenarioPack = {
      schemaVersion: 1,
      scenarios: [
        {
          id: "bad-ambiguous-rollback",
          title: "Dishonest automatic rollback after lost response",
          operationId: "reservation.hold_units",
          reversibility: "reversible",
          faultType: "timeout_after_commit",
          knownState: ["Request left relay"],
          unknownState: ["Whether provider committed hold"],
          durableState: "ambiguous",
          requiresReconciliation: false,
          automaticRollbackClaimed: true,
          safeNextActions: ["Pretend rolled back"],
          forbiddenActions: ["Wait for proof"],
        },
      ],
    };

    const result = validateScenarioPack(badPack);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("ambiguous"))).toBe(true);
  });

  it("rejects any irreversible scenario that claims automatic rollback", () => {
    const badPack: PartialFailureScenarioPack = {
      schemaVersion: 1,
      scenarios: [
        {
          id: "bad-irreversible-rollback",
          title: "Claiming rollback on external email",
          operationId: "supplier.dispatch_email",
          reversibility: "irreversible",
          faultType: "partial_failure_irreversible",
          knownState: ["SMTP accepted message"],
          unknownState: ["Whether recipient read it"],
          durableState: "awaiting_human",
          requiresReconciliation: true,
          automaticRollbackClaimed: true,
          safeNextActions: ["Notify operator"],
          forbiddenActions: ["Retry email"],
        },
      ],
    };

    const result = validateScenarioPack(badPack);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("irreversible"))).toBe(true);
  });
});
