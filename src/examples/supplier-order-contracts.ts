import type { OperationContract } from "../contracts/types.js";

export const CHECK_STOCK_CONTRACT: OperationContract = {
  id: "inventory.check_stock",
  version: "1.0.0",
  service: "inventory",
  description: "Read current available stock and snapshot version for a SKU at a warehouse.",
  requiredPermissions: ["inventory:read"],
  requiredPreconditions: [],
  reversibility: "reversible",
  idempotency: "naturally_idempotent",
  phases: {
    read: {
      supported: true,
      description: "Queries current available quantity and monotonic snapshot version without mutating state.",
    },
    prepare: {
      supported: false,
      description: "Read-only lookup requires no staging phase.",
    },
    commit: {
      supported: false,
      description: "Does not mutate external state.",
    },
    reconcile: {
      supported: true,
      strategy: "query_by_resource_state",
      description: "Re-read current SKU stock snapshot.",
    },
    compensate: {
      supported: false,
      description: "No mutation occurs; compensation is unnecessary.",
    },
  },
  recoveryGuidance: "Safe to retry directly on transient timeout; refresh snapshot version before downstream writes.",
};

export const HOLD_RESERVATION_CONTRACT: OperationContract = {
  id: "reservation.hold_units",
  version: "1.0.0",
  service: "reservation",
  description: "Place a temporary unit hold against warehouse inventory using a provider idempotency key.",
  requiredPermissions: ["inventory:reserve"],
  requiredPreconditions: ["inventorySnapshotVersion", "minAvailableStock"],
  reversibility: "reversible",
  idempotency: "provider_key",
  phases: {
    read: {
      supported: true,
      description: "Inspect existing reservation records by idempotency key or SKU.",
    },
    prepare: {
      supported: true,
      description: "Validate requested quantity against current available stock snapshot.",
    },
    commit: {
      supported: true,
      description: "Create an active reservation hold deducting available units.",
    },
    reconcile: {
      supported: true,
      strategy: "query_by_idempotency_key",
      description: "Lookup reservation by client idempotency key to confirm whether commit landed after a lost response.",
    },
    compensate: {
      supported: true,
      description: "Release the active reservation hold and restore reserved units to available stock.",
    },
  },
  recoveryGuidance:
    "On ambiguous timeout, reconcile by idempotency key before retrying. Release the hold via compensate if downstream order creation fails.",
};

export const CREATE_DRAFT_ORDER_CONTRACT: OperationContract = {
  id: "order.create_draft",
  version: "1.0.0",
  service: "draft_order",
  description: "Create a supplier draft purchase order referencing a confirmed inventory reservation.",
  requiredPermissions: ["orders:draft:write"],
  requiredPreconditions: ["reservationId"],
  reversibility: "compensatable",
  idempotency: "provider_key",
  phases: {
    read: {
      supported: true,
      description: "Fetch existing draft order by idempotency key or order ID.",
    },
    prepare: {
      supported: true,
      description: "Validate supplier ID, SKU, quantity, and active reservation reference.",
    },
    commit: {
      supported: true,
      description: "Persist a draft purchase order in DRAFT status without submitting to the supplier.",
    },
    reconcile: {
      supported: true,
      strategy: "query_by_idempotency_key",
      description: "Query draft order service by idempotency key to determine whether the draft was created.",
    },
    compensate: {
      supported: true,
      description: "Void/cancel the draft order (leaves an audit tombstone rather than erasing history).",
    },
  },
  recoveryGuidance:
    "Reconcile by idempotency key on ambiguous commit. Compensation voids the draft order while retaining audit logs.",
};

export const DISPATCH_SUPPLIER_EMAIL_CONTRACT: OperationContract = {
  id: "supplier.dispatch_email",
  version: "1.0.0",
  service: "notifications",
  description: "Send an external purchase-order notification email to a supplier contact.",
  requiredPermissions: ["supplier:notify:send"],
  requiredPreconditions: ["draftOrderId"],
  reversibility: "irreversible",
  idempotency: "none",
  phases: {
    read: {
      supported: true,
      description: "Inspect outbound delivery log for matching message metadata.",
    },
    prepare: {
      supported: true,
      description: "Render final subject, recipient list, and body digest for explicit human approval.",
    },
    commit: {
      supported: true,
      description: "Transmit email to external SMTP/API provider.",
    },
    reconcile: {
      supported: false,
      strategy: "manual_operator_check",
      description: "External mail provider cannot guarantee delivery state on connection drop; operator must inspect sent logs.",
    },
    compensate: {
      supported: false,
      description: "An externally delivered email cannot be unsent or rolled back.",
    },
  },
  recoveryGuidance:
    "Never label as rolled back. If sent in error or outcome is uncertain, pause for human operator review and send an explicit follow-up correction if needed.",
};

export const SUPPLIER_ORDER_CONTRACTS: readonly OperationContract[] = [
  CHECK_STOCK_CONTRACT,
  HOLD_RESERVATION_CONTRACT,
  CREATE_DRAFT_ORDER_CONTRACT,
  DISPATCH_SUPPLIER_EMAIL_CONTRACT,
];
