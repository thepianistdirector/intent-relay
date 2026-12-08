import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createApproval } from "../src/contracts/index.js";
import {
  CREATE_DRAFT_ORDER_CONTRACT,
  DISPATCH_SUPPLIER_EMAIL_CONTRACT,
  HOLD_RESERVATION_CONTRACT,
} from "../src/examples/supplier-order-contracts.js";
import { createSyntheticSupplierSuite } from "../src/fixtures/index.js";
import {
  DurableRelayRunner,
  FileRunStore,
  type StepHandler,
} from "../src/engine/index.js";
import type { PlannedStep } from "../src/preview/index.js";

const tempDirs: string[] = [];

function makeTempStoreDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "intent-relay-engine-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("W3-T1 durable execution and reconciliation", () => {
  it("reconciles an ambiguous post-commit timeout on restart without duplicating the reservation", () => {
    const storeDir = makeTempStoreDir();
    const suite = createSyntheticSupplierSuite({
      initialInventory: [{ sku: "SKU-42", warehouseId: "WH-1", available: 20 }],
    });

    const holdStep: PlannedStep = {
      stepId: "s1-hold",
      contract: HOLD_RESERVATION_CONTRACT,
      action: {
        operationId: HOLD_RESERVATION_CONTRACT.id,
        target: { service: "reservation", resourceType: "sku_hold", resourceId: "SKU-42" },
        args: { sku: "SKU-42", warehouseId: "WH-1", quantity: 8 },
        preconditions: { inventorySnapshotVersion: 1, minAvailableStock: 8 },
      },
      dependsOn: [],
    };
    const draftStep: PlannedStep = {
      stepId: "s2-draft",
      contract: CREATE_DRAFT_ORDER_CONTRACT,
      action: {
        operationId: CREATE_DRAFT_ORDER_CONTRACT.id,
        target: { service: "draft_order", resourceType: "purchase_order", resourceId: "SUP-9/SKU-42" },
        args: { supplierId: "SUP-9", sku: "SKU-42", quantity: 8 },
        preconditions: { reservationId: "from:s1-hold" },
      },
      dependsOn: ["s1-hold"],
    };
    const steps = [holdStep, draftStep];
    const approvals = {
      "s1-hold": createApproval({
        contract: HOLD_RESERVATION_CONTRACT,
        action: holdStep.action,
        approvedBy: "ops-1",
        approvedAt: "2026-12-08T15:00:00.000Z",
        expiresAt: "2026-12-08T16:00:00.000Z",
        grantedPermissions: ["inventory:reserve"],
      }),
      "s2-draft": createApproval({
        contract: CREATE_DRAFT_ORDER_CONTRACT,
        action: draftStep.action,
        approvedBy: "ops-1",
        approvedAt: "2026-12-08T15:00:00.000Z",
        expiresAt: "2026-12-08T16:00:00.000Z",
        grantedPermissions: ["orders:draft:write"],
      }),
    };

    let holdCommitCalls = 0;
    const handlers: Record<string, StepHandler> = {
      "reservation.hold_units": {
        commit: ({ idempotencyKey }) => {
          holdCommitCalls += 1;
          const res = suite.reservation.holdUnits({
            idempotencyKey,
            sku: "SKU-42",
            warehouseId: "WH-1",
            quantity: 8,
            expectedVersion: 1,
          });
          return { providerRef: res.reservationId, output: { reservationId: res.reservationId } };
        },
        reconcile: ({ idempotencyKey }) => {
          const found = suite.reservation.reconcileByKey(idempotencyKey);
          return found
            ? { found: true, providerRef: found.reservationId, output: { reservationId: found.reservationId } }
            : { found: false };
        },
      },
      "order.create_draft": {
        commit: ({ idempotencyKey, previousOutputs }) => {
          const reservationId = String(previousOutputs["s1-hold"]?.reservationId ?? "");
          const ord = suite.draftOrders.createDraftOrder({
            idempotencyKey,
            supplierId: "SUP-9",
            sku: "SKU-42",
            quantity: 8,
            reservationId,
          });
          return { providerRef: ord.orderId, output: { orderId: ord.orderId } };
        },
        reconcile: ({ idempotencyKey }) => {
          const found = suite.draftOrders.reconcileByKey(idempotencyKey);
          return found
            ? { found: true, providerRef: found.orderId, output: { orderId: found.orderId } }
            : { found: false };
        },
      },
    };

    // Inject post-apply timeout on holdUnits (effect lands, response lost!)
    suite.reservation.injectNextFault("holdUnits", "fail_after_apply");

    const runner1 = new DurableRelayRunner(new FileRunStore(storeDir), handlers);
    const firstAttempt = runner1.executeRun({
      runId: "run-ambiguous-1",
      steps,
      approvals,
      now: "2026-12-08T15:05:00.000Z",
    });

    expect(firstAttempt.status).toBe("paused_ambiguous");
    expect(firstAttempt.steps["s1-hold"]?.status).toBe("ambiguous");
    expect(firstAttempt.steps["s2-draft"]?.status).toBe("pending");
    expect(holdCommitCalls).toBe(1);

    // Simulate process restart with a fresh runner reading the persisted file store
    const runner2 = new DurableRelayRunner(new FileRunStore(storeDir), handlers);
    const resumed = runner2.resumeRun({
      runId: "run-ambiguous-1",
      steps,
      approvals,
      now: "2026-12-08T15:06:00.000Z",
    });

    expect(resumed.status).toBe("completed");
    expect(resumed.steps["s1-hold"]?.status).toBe("reconciled");
    expect(resumed.steps["s2-draft"]?.status).toBe("committed");
    // Reconciliation discovered the committed hold without re-invoking commit!
    expect(holdCommitCalls).toBe(1);
    expect(suite.inventory.checkStock("SKU-42", "WH-1").available).toBe(12);
  });

  it("pauses in awaiting_human when an irreversible step without automated reconciliation fails ambiguously", () => {
    const storeDir = makeTempStoreDir();
    const suite = createSyntheticSupplierSuite({ initialInventory: [] });

    const emailStep: PlannedStep = {
      stepId: "s1-email",
      contract: DISPATCH_SUPPLIER_EMAIL_CONTRACT,
      action: {
        operationId: DISPATCH_SUPPLIER_EMAIL_CONTRACT.id,
        target: { service: "notifications", resourceType: "supplier_email", resourceId: "SUP-9" },
        args: { recipient: "ops@supplier.example", subject: "PO", bodyDigest: "sha256:123" },
        preconditions: { draftOrderId: "ord_0001" },
      },
      dependsOn: [],
    };
    const approvals = {
      "s1-email": createApproval({
        contract: DISPATCH_SUPPLIER_EMAIL_CONTRACT,
        action: emailStep.action,
        approvedBy: "ops-1",
        approvedAt: "2026-12-08T15:00:00.000Z",
        expiresAt: "2026-12-08T16:00:00.000Z",
        grantedPermissions: ["supplier:notify:send"],
      }),
    };

    const handlers: Record<string, StepHandler> = {
      "supplier.dispatch_email": {
        commit: () => {
          const sent = suite.notifications.dispatchEmail({
            recipient: "ops@supplier.example",
            subject: "PO",
            bodyDigest: "sha256:123",
          });
          return { providerRef: sent.messageId, output: { messageId: sent.messageId } };
        },
      },
    };

    suite.notifications.injectNextFault("dispatchEmail", "fail_after_apply");
    const runner = new DurableRelayRunner(new FileRunStore(storeDir), handlers);
    const first = runner.executeRun({
      runId: "run-irrev-1",
      steps: [emailStep],
      approvals,
      now: "2026-12-08T15:05:00.000Z",
    });
    expect(first.status).toBe("paused_ambiguous");

    // Resume cannot auto-reconcile or auto-retry an irreversible email; pauses for human review!
    const resumed = runner.resumeRun({
      runId: "run-irrev-1",
      steps: [emailStep],
      approvals,
      now: "2026-12-08T15:06:00.000Z",
    });
    expect(resumed.status).toBe("awaiting_human");
    expect(resumed.steps["s1-email"]?.status).toBe("awaiting_human");
    expect(suite.notifications.listSent().length).toBe(1);
  });
});
