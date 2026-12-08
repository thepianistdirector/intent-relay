import { describe, expect, it } from "vitest";
import {
  computeActionDigest,
  createApproval,
  validateOperationContract,
  verifyApproval,
  type OperationContract,
  type ProposedAction,
} from "../src/contracts/index.js";
import {
  CHECK_STOCK_CONTRACT,
  CREATE_DRAFT_ORDER_CONTRACT,
  DISPATCH_SUPPLIER_EMAIL_CONTRACT,
  HOLD_RESERVATION_CONTRACT,
  SUPPLIER_ORDER_CONTRACTS,
} from "../src/examples/supplier-order-contracts.js";

describe("W1-T1 operation contracts", () => {
  it("declares permissions and reversibility limits on all supplier-order example operations", () => {
    expect(SUPPLIER_ORDER_CONTRACTS.length).toBeGreaterThanOrEqual(3);
    for (const contract of SUPPLIER_ORDER_CONTRACTS) {
      const validation = validateOperationContract(contract);
      expect(validation.valid, `${contract.id}: ${validation.errors.join("; ")}`).toBe(true);
      expect(contract.requiredPermissions.length).toBeGreaterThan(0);
    }

    expect(CHECK_STOCK_CONTRACT.reversibility).toBe("reversible");
    expect(HOLD_RESERVATION_CONTRACT.reversibility).toBe("reversible");
    expect(CREATE_DRAFT_ORDER_CONTRACT.reversibility).toBe("compensatable");
    expect(DISPATCH_SUPPLIER_EMAIL_CONTRACT.reversibility).toBe("irreversible");
    expect(DISPATCH_SUPPLIER_EMAIL_CONTRACT.phases.compensate.supported).toBe(false);
  });

  it("rejects contracts that claim an irreversible operation supports compensation", () => {
    const dishonest: OperationContract = {
      ...DISPATCH_SUPPLIER_EMAIL_CONTRACT,
      phases: {
        ...DISPATCH_SUPPLIER_EMAIL_CONTRACT.phases,
        compensate: {
          supported: true,
          description: "Pretend we can unsend an external email",
        },
      },
    };
    const result = validateOperationContract(dishonest);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.toLowerCase().includes("irreversible"))).toBe(true);
  });

  it("rejects contracts with empty permission scopes or reversible ops missing compensation", () => {
    const noPerms: OperationContract = {
      ...HOLD_RESERVATION_CONTRACT,
      requiredPermissions: [],
    };
    expect(validateOperationContract(noPerms).valid).toBe(false);

    const missingComp: OperationContract = {
      ...HOLD_RESERVATION_CONTRACT,
      phases: {
        ...HOLD_RESERVATION_CONTRACT.phases,
        compensate: {
          supported: false,
          description: "None",
        },
      },
    };
    expect(validateOperationContract(missingComp).valid).toBe(false);

    const dishonestReconcile: OperationContract = {
      ...DISPATCH_SUPPLIER_EMAIL_CONTRACT,
      phases: {
        ...DISPATCH_SUPPLIER_EMAIL_CONTRACT.phases,
        reconcile: {
          supported: false,
          strategy: "query_by_idempotency_key",
          description: "Unsupported reconcile cannot claim automated query strategy",
        },
      },
    };
    expect(validateOperationContract(dishonestReconcile).valid).toBe(false);
  });

  it("rejects creating an approval when target.service disagrees with the contract", () => {
    expect(() =>
      createApproval({
        contract: HOLD_RESERVATION_CONTRACT,
        action: {
          operationId: HOLD_RESERVATION_CONTRACT.id,
          target: { service: "wrong_service", resourceType: "sku_hold", resourceId: "SKU-42" },
          args: { sku: "SKU-42", quantity: 10 },
          preconditions: {},
        },
        approvedBy: "ops-reviewer-1",
        approvedAt: "2026-12-08T14:00:00.000Z",
        expiresAt: "2026-12-08T14:30:00.000Z",
        grantedPermissions: ["inventory:reserve"],
      }),
    ).toThrow(/target\.service/);
  });
});

describe("W1-T1 approval binding", () => {
  const baseAction: ProposedAction = {
    operationId: HOLD_RESERVATION_CONTRACT.id,
    target: {
      service: "reservation",
      resourceType: "sku_hold",
      resourceId: "SKU-42",
    },
    args: {
      sku: "SKU-42",
      quantity: 10,
      warehouseId: "WH-AR-1",
    },
    preconditions: {
      minAvailableStock: 10,
      inventorySnapshotVersion: "v7",
    },
  };

  it("produces identical digests regardless of object key ordering", () => {
    const reordered: ProposedAction = {
      operationId: baseAction.operationId,
      target: {
        resourceId: "SKU-42",
        resourceType: "sku_hold",
        service: "reservation",
      },
      args: {
        warehouseId: "WH-AR-1",
        quantity: 10,
        sku: "SKU-42",
      },
      preconditions: {
        inventorySnapshotVersion: "v7",
        minAvailableStock: 10,
      },
    };
    expect(computeActionDigest(HOLD_RESERVATION_CONTRACT, baseAction)).toBe(
      computeActionDigest(HOLD_RESERVATION_CONTRACT, reordered),
    );
  });

  it("validates a bound approval and invalidates it when args, target, or preconditions change", () => {
    const approval = createApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: baseAction,
      approvedBy: "ops-reviewer-1",
      approvedAt: "2026-12-08T14:00:00.000Z",
      expiresAt: "2026-12-08T14:30:00.000Z",
      grantedPermissions: ["inventory:reserve"],
    });

    const ok = verifyApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: baseAction,
      approval,
      now: "2026-12-08T14:05:00.000Z",
    });
    expect(ok.valid).toBe(true);

    const changedQuantity = verifyApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: { ...baseAction, args: { ...baseAction.args, quantity: 11 } },
      approval,
      now: "2026-12-08T14:05:00.000Z",
    });
    expect(changedQuantity.valid).toBe(false);
    if (!changedQuantity.valid) {
      expect(changedQuantity.reason).toBe("digest_mismatch");
    }

    const changedTarget = verifyApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: {
        ...baseAction,
        target: { ...baseAction.target, resourceId: "SKU-99" },
      },
      approval,
      now: "2026-12-08T14:05:00.000Z",
    });
    expect(changedTarget.valid).toBe(false);
    if (!changedTarget.valid) {
      expect(changedTarget.reason).toBe("digest_mismatch");
    }

    const changedPrecondition = verifyApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: {
        ...baseAction,
        preconditions: { ...baseAction.preconditions, inventorySnapshotVersion: "v8" },
      },
      approval,
      now: "2026-12-08T14:05:00.000Z",
    });
    expect(changedPrecondition.valid).toBe(false);
    if (!changedPrecondition.valid) {
      expect(changedPrecondition.reason).toBe("digest_mismatch");
    }
  });

  it("rejects expired approvals and approvals missing required permissions", () => {
    const approval = createApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: baseAction,
      approvedBy: "ops-reviewer-1",
      approvedAt: "2026-12-08T14:00:00.000Z",
      expiresAt: "2026-12-08T14:30:00.000Z",
      grantedPermissions: ["inventory:reserve"],
    });

    const expired = verifyApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: baseAction,
      approval,
      now: "2026-12-08T14:30:01.000Z",
    });
    expect(expired.valid).toBe(false);
    if (!expired.valid) {
      expect(expired.reason).toBe("approval_expired");
    }

    const insufficient = verifyApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: baseAction,
      approval: { ...approval, grantedPermissions: ["inventory:read"] },
      now: "2026-12-08T14:05:00.000Z",
    });
    expect(insufficient.valid).toBe(false);
    if (!insufficient.valid) {
      expect(insufficient.reason).toBe("missing_permissions");
    }
  });
});
