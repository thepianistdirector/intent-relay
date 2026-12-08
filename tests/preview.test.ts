import { describe, expect, it } from "vitest";
import { createApproval } from "../src/contracts/index.js";
import {
  CHECK_STOCK_CONTRACT,
  CREATE_DRAFT_ORDER_CONTRACT,
  DISPATCH_SUPPLIER_EMAIL_CONTRACT,
  HOLD_RESERVATION_CONTRACT,
} from "../src/examples/supplier-order-contracts.js";
import {
  buildChangePreview,
  renderChangePreviewMarkdown,
  verifyPlanApprovals,
  type PlannedStep,
} from "../src/preview/index.js";

describe("W2-T2 human-readable change preview and plan approval verification", () => {
  const steps: readonly PlannedStep[] = [
    {
      stepId: "s1-check",
      contract: CHECK_STOCK_CONTRACT,
      action: {
        operationId: CHECK_STOCK_CONTRACT.id,
        target: { service: "inventory", resourceType: "sku_stock", resourceId: "SKU-42" },
        args: { sku: "SKU-42", warehouseId: "WH-1" },
        preconditions: {},
      },
      dependsOn: [],
    },
    {
      stepId: "s2-hold",
      contract: HOLD_RESERVATION_CONTRACT,
      action: {
        operationId: HOLD_RESERVATION_CONTRACT.id,
        target: { service: "reservation", resourceType: "sku_hold", resourceId: "SKU-42" },
        args: { sku: "SKU-42", warehouseId: "WH-1", quantity: 10 },
        preconditions: { inventorySnapshotVersion: 1, minAvailableStock: 10 },
      },
      dependsOn: ["s1-check"],
    },
    {
      stepId: "s3-draft",
      contract: CREATE_DRAFT_ORDER_CONTRACT,
      action: {
        operationId: CREATE_DRAFT_ORDER_CONTRACT.id,
        target: { service: "draft_order", resourceType: "purchase_order", resourceId: "SUP-9/SKU-42" },
        args: { supplierId: "SUP-9", sku: "SKU-42", quantity: 10 },
        preconditions: { reservationId: "RSV-1" },
      },
      dependsOn: ["s2-hold"],
    },
  ];

  it("builds a structured preview and readable Markdown identifying affected records, scopes, and digests", () => {
    const preview = buildChangePreview({ planId: "plan-1", steps });

    expect(preview.affectedRecords).toContain("reservation:sku_hold:SKU-42");
    expect(preview.affectedRecords).toContain("draft_order:purchase_order:SUP-9/SKU-42");
    expect(preview.allRequiredPermissions).toEqual([
      "inventory:read",
      "inventory:reserve",
      "orders:draft:write",
    ]);
    expect(preview.hasIrreversibleSteps).toBe(false);
    expect(preview.planDigest).toMatch(/^sha256:[0-9a-f]{64}$/);

    const md = renderChangePreviewMarkdown(preview);
    expect(md).toContain("SKU-42");
    expect(md).toContain("inventory:reserve");
    expect(md).toContain("orders:draft:write");
    expect(md).toContain("reversible");
    expect(md).toContain("compensatable");
    expect(md).toContain(preview.planDigest);
  });

  it("flags irreversible steps explicitly in the rendered preview", () => {
    const withEmail: readonly PlannedStep[] = [
      ...steps,
      {
        stepId: "s4-notify",
        contract: DISPATCH_SUPPLIER_EMAIL_CONTRACT,
        action: {
          operationId: DISPATCH_SUPPLIER_EMAIL_CONTRACT.id,
          target: { service: "notifications", resourceType: "supplier_email", resourceId: "SUP-9" },
          args: { recipient: "orders@supplier.example", subject: "Draft PO SKU-42", bodyDigest: "sha256:abc" },
          preconditions: { draftOrderId: "DRAFT-1" },
        },
        dependsOn: ["s3-draft"],
      },
    ];
    const preview = buildChangePreview({ planId: "plan-irrev", steps: withEmail });
    expect(preview.hasIrreversibleSteps).toBe(true);
    const md = renderChangePreviewMarkdown(preview);
    expect(md).toContain("IRREVERSIBLE");
    expect(md).toContain("cannot be rolled back");
  });

  it("invalidates prior approval when quantity or target changes after preview", () => {
    const approvals = {
      "s2-hold": createApproval({
        contract: HOLD_RESERVATION_CONTRACT,
        action: steps[1]!.action,
        approvedBy: "ops-lead",
        approvedAt: "2026-12-08T15:00:00.000Z",
        expiresAt: "2026-12-08T15:30:00.000Z",
        grantedPermissions: ["inventory:reserve"],
      }),
      "s3-draft": createApproval({
        contract: CREATE_DRAFT_ORDER_CONTRACT,
        action: steps[2]!.action,
        approvedBy: "ops-lead",
        approvedAt: "2026-12-08T15:00:00.000Z",
        expiresAt: "2026-12-08T15:30:00.000Z",
        grantedPermissions: ["orders:draft:write"],
      }),
    };

    const validCheck = verifyPlanApprovals({
      steps,
      approvals,
      now: "2026-12-08T15:05:00.000Z",
    });
    expect(validCheck.valid).toBe(true);

    // Mutate quantity in s2-hold
    const mutatedQtySteps: readonly PlannedStep[] = steps.map((s) =>
      s.stepId === "s2-hold"
        ? { ...s, action: { ...s.action, args: { ...s.action.args, quantity: 99 } } }
        : s,
    );
    const qtyCheck = verifyPlanApprovals({
      steps: mutatedQtySteps,
      approvals,
      now: "2026-12-08T15:05:00.000Z",
    });
    expect(qtyCheck.valid).toBe(false);
    expect(qtyCheck.failures).toEqual([
      expect.objectContaining({ stepId: "s2-hold", reason: "digest_mismatch" }),
    ]);

    // Mutate target in s3-draft
    const mutatedTargetSteps: readonly PlannedStep[] = steps.map((s) =>
      s.stepId === "s3-draft"
        ? {
            ...s,
            action: {
              ...s.action,
              target: { ...s.action.target, resourceId: "SUP-9/SKU-OTHER" },
            },
          }
        : s,
    );
    const targetCheck = verifyPlanApprovals({
      steps: mutatedTargetSteps,
      approvals,
      now: "2026-12-08T15:05:00.000Z",
    });
    expect(targetCheck.valid).toBe(false);
    expect(targetCheck.failures).toEqual([
      expect.objectContaining({ stepId: "s3-draft", reason: "digest_mismatch" }),
    ]);
  });
});
