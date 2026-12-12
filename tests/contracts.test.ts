import { describe, expect, it } from "vitest";
import {
  computeActionDigest,
  createApproval,
  validateOperationContract,
  verifyApproval,
  type JsonObject,
  type OperationContract,
  type ProposedAction,
} from "../src/contracts/index.js";
import {
  CHECK_STOCK_CONTRACT,
  DISPATCH_SUPPLIER_EMAIL_CONTRACT,
  HOLD_RESERVATION_CONTRACT,
  SUPPLIER_ORDER_CONTRACTS,
} from "../src/examples/supplier-order-contracts.js";
import {
  NOTIFICATION_CONTRACTS,
  POST_SLACK_NOTIFICATION_CONTRACT,
} from "../src/examples/notification-contracts.js";

describe("W1-T1 operation contracts", () => {
  it("validates all canonical supplier-order contracts and marks supplier email non-compensatable", () => {
    for (const contract of SUPPLIER_ORDER_CONTRACTS) {
      const validation = validateOperationContract(contract);
      expect(validation.valid, `${contract.id}: ${validation.errors.join("; ")}`).toBe(true);
    }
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

  it("rejects contracts with empty permissions, missing compensation on reversible ops, dishonest reconcile, or read-only compensation", () => {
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

    const readOnlyWithComp: OperationContract = {
      ...CHECK_STOCK_CONTRACT,
      phases: {
        ...CHECK_STOCK_CONTRACT.phases,
        compensate: {
          supported: true,
          description: "Invalid compensation on read-only op",
        },
      },
    };
    expect(validateOperationContract(readOnlyWithComp).valid).toBe(false);
  });

  it("rejects creating an approval when target.service disagrees with the contract", () => {
    expect(() =>
      createApproval({
        contract: HOLD_RESERVATION_CONTRACT,
        action: {
          operationId: HOLD_RESERVATION_CONTRACT.id,
          target: { service: "wrong_service", resourceType: "sku_hold", resourceId: "SKU-42" },
          args: { sku: "SKU-42", quantity: 10 },
          preconditions: { inventorySnapshotVersion: "v7", minAvailableStock: 10 },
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

  it("produces identical digests regardless of object key ordering and rejects non-JSON values", () => {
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

    const nonJsonAction = {
      ...baseAction,
      args: { sku: "SKU-42", createdAt: new Date("2026-12-08T00:00:00Z") },
    } as unknown as ProposedAction;
    expect(() => computeActionDigest(HOLD_RESERVATION_CONTRACT, nonJsonAction)).toThrow(TypeError);
  });

  it("invalidates approval when an own __proto__ key from parsed JSON changes", () => {
    const parsedArgs1 = JSON.parse('{"__proto__":{"qty":1},"sku":"SKU-42","quantity":10}') as JsonObject;
    const parsedArgs2 = JSON.parse('{"__proto__":{"qty":999},"sku":"SKU-42","quantity":10}') as JsonObject;
    const action1: ProposedAction = { ...baseAction, args: parsedArgs1 };
    const action2: ProposedAction = { ...baseAction, args: parsedArgs2 };

    const approval = createApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: action1,
      approvedBy: "ops-reviewer-1",
      approvedAt: "2026-12-08T14:00:00.000Z",
      expiresAt: "2026-12-08T14:30:00.000Z",
      grantedPermissions: ["inventory:reserve"],
    });

    const verified = verifyApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: action2,
      approval,
      now: "2026-12-08T14:05:00.000Z",
    });
    expect(verified.valid).toBe(false);
    if (!verified.valid) {
      expect(verified.reason).toBe("digest_mismatch");
    }
  });

  it("rejects sparse arrays and non-enumerable or symbol keys that the digest would not cover", () => {
    // eslint-disable-next-line no-sparse-arrays
    const sparse = { ...baseAction, args: { ...baseAction.args, lines: [, 1] } } as unknown as ProposedAction;
    expect(() => computeActionDigest(HOLD_RESERVATION_CONTRACT, sparse)).toThrow(TypeError);

    const extraKeyArray = Object.assign([1, 2], { note: "x" });
    expect(() =>
      computeActionDigest(HOLD_RESERVATION_CONTRACT, {
        ...baseAction,
        args: { ...baseAction.args, lines: extraKeyArray },
      }),
    ).toThrow(TypeError);

    const proto = Array.prototype as unknown as Record<string, unknown>;
    proto["0"] = null;
    try {
      // eslint-disable-next-line no-sparse-arrays
      const inheritedHole = { ...baseAction, args: { ...baseAction.args, lines: [, 1] } } as unknown as ProposedAction;
      expect(() => computeActionDigest(HOLD_RESERVATION_CONTRACT, inheritedHole)).toThrow(TypeError);
    } finally {
      delete proto["0"];
    }

    const hiddenArgs = { ...baseAction.args };
    Object.defineProperty(hiddenArgs, "quantity", { value: 999, enumerable: false });
    expect(() =>
      computeActionDigest(HOLD_RESERVATION_CONTRACT, { ...baseAction, args: hiddenArgs }),
    ).toThrow(TypeError);

    const symbolArgs = { ...baseAction.args, [Symbol("qty")]: 999 } as unknown as JsonObject;
    expect(() =>
      computeActionDigest(HOLD_RESERVATION_CONTRACT, { ...baseAction, args: symbolArgs }),
    ).toThrow(TypeError);

    const hiddenPreconditions = { inventorySnapshotVersion: "v7" };
    Object.defineProperty(hiddenPreconditions, "minAvailableStock", { value: 10, enumerable: false });
    const hiddenAction: ProposedAction = {
      ...baseAction,
      preconditions: hiddenPreconditions as JsonObject,
    };
    expect(() =>
      createApproval({
        contract: HOLD_RESERVATION_CONTRACT,
        action: hiddenAction,
        approvedBy: "ops-reviewer-1",
        approvedAt: "2026-12-08T14:00:00.000Z",
        expiresAt: "2026-12-08T14:30:00.000Z",
        grantedPermissions: ["inventory:reserve"],
      }),
    ).toThrow(/required preconditions/);
    const approval = createApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: baseAction,
      approvedBy: "ops-reviewer-1",
      approvedAt: "2026-12-08T14:00:00.000Z",
      expiresAt: "2026-12-08T14:30:00.000Z",
      grantedPermissions: ["inventory:reserve"],
    });
    const verified = verifyApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: hiddenAction,
      approval,
      now: "2026-12-08T14:05:00.000Z",
    });
    expect(verified.valid).toBe(false);
    if (!verified.valid) {
      expect(verified.reason).toBe("missing_preconditions");
    }
  });

  it("rejects missing required preconditions in both createApproval and verifyApproval", () => {
    const missingPrecondAction: ProposedAction = {
      ...baseAction,
      preconditions: { inventorySnapshotVersion: "v7" },
    };

    expect(() =>
      createApproval({
        contract: HOLD_RESERVATION_CONTRACT,
        action: missingPrecondAction,
        approvedBy: "ops-reviewer-1",
        approvedAt: "2026-12-08T14:00:00.000Z",
        expiresAt: "2026-12-08T14:30:00.000Z",
        grantedPermissions: ["inventory:reserve"],
      }),
    ).toThrow(/required preconditions/);

    const validApproval = createApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: baseAction,
      approvedBy: "ops-reviewer-1",
      approvedAt: "2026-12-08T14:00:00.000Z",
      expiresAt: "2026-12-08T14:30:00.000Z",
      grantedPermissions: ["inventory:reserve"],
    });
    const verified = verifyApproval({
      contract: HOLD_RESERVATION_CONTRACT,
      action: missingPrecondAction,
      approval: validApproval,
      now: "2026-12-08T14:05:00.000Z",
    });
    expect(verified.valid).toBe(false);
    if (!verified.valid) {
      expect(verified.reason).toBe("missing_preconditions");
      expect(verified.missingPreconditions).toEqual(["minAvailableStock"]);
    }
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

describe("IR-Q01 notification contract", () => {
  const baseAction: ProposedAction = {
    operationId: POST_SLACK_NOTIFICATION_CONTRACT.id,
    target: { service: "notifications", resourceType: "slack_webhook", resourceId: "hook-ops-alerts" },
    args: {
      recipient: "ops-oncall",
      channel: "#ops-alerts",
      message: "Production deploy finished: v1.2.3",
    },
    preconditions: {
      webhookEndpoint: "https://hooks.slack.com/services/T00/B00/secret",
      messageDigest: "sha256:9f2c0000",
    },
  };

  const approve = () =>
    createApproval({
      contract: POST_SLACK_NOTIFICATION_CONTRACT,
      action: baseAction,
      approvedBy: "release-captain",
      approvedAt: "2026-12-08T14:00:00.000Z",
      expiresAt: "2026-12-08T14:30:00.000Z",
      grantedPermissions: ["slack:notify:send"],
    });

  const verify = (action: ProposedAction) =>
    verifyApproval({
      contract: POST_SLACK_NOTIFICATION_CONTRACT,
      action,
      approval: approve(),
      now: "2026-12-08T14:05:00.000Z",
    });

  it("validates the canonical notification contract and refuses compensation for an irreversible post", () => {
    for (const contract of NOTIFICATION_CONTRACTS) {
      const validation = validateOperationContract(contract);
      expect(validation.valid, `${contract.id}: ${validation.errors.join("; ")}`).toBe(true);
    }
    expect(POST_SLACK_NOTIFICATION_CONTRACT.reversibility).toBe("irreversible");
    expect(POST_SLACK_NOTIFICATION_CONTRACT.phases.commit.supported).toBe(true);
    expect(POST_SLACK_NOTIFICATION_CONTRACT.phases.compensate.supported).toBe(false);
    expect(POST_SLACK_NOTIFICATION_CONTRACT.phases.reconcile.strategy).toBe("manual_operator_check");
  });

  it("rejects a notification contract that claims the post can be rolled back", () => {
    const dishonest: OperationContract = {
      ...POST_SLACK_NOTIFICATION_CONTRACT,
      phases: {
        ...POST_SLACK_NOTIFICATION_CONTRACT.phases,
        compensate: {
          supported: true,
          description: "Pretend we can unsend an external chat message",
        },
      },
    };
    const result = validateOperationContract(dishonest);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.toLowerCase().includes("irreversible"))).toBe(true);
  });

  it("binds the approval to recipient, channel and message, failing when any mutates", () => {
    expect(verify(baseAction).valid).toBe(true);

    const changedRecipient = verify({ ...baseAction, args: { ...baseAction.args, recipient: "ops-night" } });
    expect(changedRecipient.valid).toBe(false);
    if (!changedRecipient.valid) {
      expect(changedRecipient.reason).toBe("digest_mismatch");
    }

    const changedChannel = verify({ ...baseAction, args: { ...baseAction.args, channel: "#deployments" } });
    expect(changedChannel.valid).toBe(false);
    if (!changedChannel.valid) {
      expect(changedChannel.reason).toBe("digest_mismatch");
    }

    const changedMessage = verify({
      ...baseAction,
      args: { ...baseAction.args, message: "Production deploy finished: v1.2.4" },
    });
    expect(changedMessage.valid).toBe(false);
    if (!changedMessage.valid) {
      expect(changedMessage.reason).toBe("digest_mismatch");
    }
  });

  it("binds the approval to the webhook endpoint and message digest preconditions", () => {
    const changedEndpoint = verify({
      ...baseAction,
      preconditions: { ...baseAction.preconditions, webhookEndpoint: "https://hooks.slack.com/services/T00/B00/other" },
    });
    expect(changedEndpoint.valid).toBe(false);
    if (!changedEndpoint.valid) {
      expect(changedEndpoint.reason).toBe("digest_mismatch");
    }

    const changedDigest = verify({
      ...baseAction,
      preconditions: { ...baseAction.preconditions, messageDigest: "sha256:00000000" },
    });
    expect(changedDigest.valid).toBe(false);
    if (!changedDigest.valid) {
      expect(changedDigest.reason).toBe("digest_mismatch");
    }
  });
});
