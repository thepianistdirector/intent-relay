import { FaultInjector, ProviderFaultError, type FaultMode } from "./faults.js";

export interface StockSeed {
  readonly sku: string;
  readonly warehouseId: string;
  readonly available: number;
}

export interface StockSnapshot {
  readonly sku: string;
  readonly warehouseId: string;
  readonly available: number;
  readonly reserved: number;
  readonly version: number;
}

interface MutableStock {
  sku: string;
  warehouseId: string;
  available: number;
  reserved: number;
  version: number;
}

export interface HoldUnitsInput {
  readonly idempotencyKey: string;
  readonly sku: string;
  readonly warehouseId: string;
  readonly quantity: number;
  readonly expectedVersion?: number;
}

export interface ReservationRecord {
  readonly reservationId: string;
  readonly idempotencyKey: string;
  readonly sku: string;
  readonly warehouseId: string;
  readonly quantity: number;
  readonly status: "active" | "released";
}

export interface CreateDraftOrderInput {
  readonly idempotencyKey: string;
  readonly supplierId: string;
  readonly sku: string;
  readonly quantity: number;
  readonly reservationId: string;
}

export interface DraftOrderRecord {
  readonly orderId: string;
  readonly idempotencyKey: string;
  readonly supplierId: string;
  readonly sku: string;
  readonly quantity: number;
  readonly reservationId: string;
  readonly status: "DRAFT" | "VOIDED";
}

export interface DispatchEmailInput {
  readonly recipient: string;
  readonly subject: string;
  readonly bodyDigest: string;
}

export interface SentEmailRecord {
  readonly messageId: string;
  readonly recipient: string;
  readonly subject: string;
  readonly bodyDigest: string;
}

function stockKey(sku: string, warehouseId: string): string {
  return `${warehouseId}::${sku}`;
}

export class InventoryService {
  private readonly records = new Map<string, MutableStock>();
  private readonly faults = new FaultInjector<"checkStock">();

  constructor(seeds: readonly StockSeed[]) {
    for (const seed of seeds) {
      if (!Number.isInteger(seed.available) || seed.available < 0) {
        throw new Error(`Initial available stock must be a non-negative integer for ${seed.sku}`);
      }
      const key = stockKey(seed.sku, seed.warehouseId);
      if (this.records.has(key)) {
        throw new Error(`Duplicate initial stock seed for ${seed.sku}@${seed.warehouseId}`);
      }
      this.records.set(key, {
        sku: seed.sku,
        warehouseId: seed.warehouseId,
        available: seed.available,
        reserved: 0,
        version: 1,
      });
    }
  }

  injectNextFault(method: "checkStock", mode: FaultMode): void {
    this.faults.injectNextFault(method, mode);
  }

  checkStock(sku: string, warehouseId: string): StockSnapshot {
    const fault = this.faults.consumeFault("checkStock");
    if (fault === "fail_before_apply") {
      throw new ProviderFaultError("inventory", "checkStock", fault);
    }
    const record = this.getMutableRecord(sku, warehouseId);
    const snapshot: StockSnapshot = { ...record };
    if (fault === "fail_after_apply") {
      throw new ProviderFaultError("inventory", "checkStock", fault);
    }
    return snapshot;
  }

  mutateExternalStock(sku: string, warehouseId: string, delta: number): StockSnapshot {
    if (!Number.isInteger(delta)) {
      throw new Error("Stock delta must be an integer");
    }
    const record = this.getMutableRecord(sku, warehouseId);
    const nextAvailable = record.available + delta;
    if (nextAvailable < 0) {
      throw new Error(`External stock mutation would make ${sku} negative`);
    }
    record.available = nextAvailable;
    record.version += 1;
    return { ...record };
  }

  /** Internal helper used by ReservationService within the synthetic fixture suite. */
  applyHold(sku: string, warehouseId: string, quantity: number, expectedVersion?: number): void {
    const record = this.getMutableRecord(sku, warehouseId);
    if (expectedVersion !== undefined && record.version !== expectedVersion) {
      throw new Error(
        `Stale inventory version for ${sku}@${warehouseId}: expected v${expectedVersion}, actual v${record.version}`,
      );
    }
    if (record.available < quantity) {
      throw new Error(
        `Insufficient stock for ${sku}@${warehouseId}: requested ${quantity}, available ${record.available}`,
      );
    }
    record.available -= quantity;
    record.reserved += quantity;
    record.version += 1;
  }

  /** Internal helper used by ReservationService when compensating a hold. */
  applyRelease(sku: string, warehouseId: string, quantity: number): void {
    const record = this.getMutableRecord(sku, warehouseId);
    if (record.reserved < quantity) {
      throw new Error(`Cannot release ${quantity} units of ${sku}; only ${record.reserved} reserved`);
    }
    record.reserved -= quantity;
    record.available += quantity;
    record.version += 1;
  }

  private getMutableRecord(sku: string, warehouseId: string): MutableStock {
    const record = this.records.get(stockKey(sku, warehouseId));
    if (!record) {
      throw new Error(`Unknown SKU ${sku} at warehouse ${warehouseId}`);
    }
    return record;
  }
}

export class ReservationService {
  private readonly byId = new Map<string, ReservationRecord>();
  private readonly byKey = new Map<string, string>();
  private readonly faults = new FaultInjector<"holdUnits" | "releaseHold">();
  private seq = 0;

  constructor(private readonly inventory: InventoryService) {}

  injectNextFault(method: "holdUnits" | "releaseHold", mode: FaultMode): void {
    this.faults.injectNextFault(method, mode);
  }

  holdUnits(input: HoldUnitsInput): ReservationRecord {
    const fault = this.faults.consumeFault("holdUnits");
    if (fault === "fail_before_apply") {
      throw new ProviderFaultError("reservation", "holdUnits", fault);
    }
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new Error("Reservation quantity must be a positive integer");
    }
    if (input.idempotencyKey.trim().length === 0) {
      throw new Error("Reservation idempotencyKey must be non-empty");
    }

    const existingId = this.byKey.get(input.idempotencyKey);
    if (existingId) {
      const existing = this.byId.get(existingId);
      if (!existing) {
        throw new Error(`Corrupt reservation index for key ${input.idempotencyKey}`);
      }
      if (
        existing.sku !== input.sku ||
        existing.warehouseId !== input.warehouseId ||
        existing.quantity !== input.quantity
      ) {
        throw new Error(
          `Idempotency key "${input.idempotencyKey}" already used with different reservation parameters`,
        );
      }
      if (fault === "fail_after_apply") {
        throw new ProviderFaultError("reservation", "holdUnits", fault);
      }
      return { ...existing };
    }

    this.inventory.applyHold(input.sku, input.warehouseId, input.quantity, input.expectedVersion);
    this.seq += 1;
    const record: ReservationRecord = {
      reservationId: `rsv_${String(this.seq).padStart(4, "0")}`,
      idempotencyKey: input.idempotencyKey,
      sku: input.sku,
      warehouseId: input.warehouseId,
      quantity: input.quantity,
      status: "active",
    };
    this.byId.set(record.reservationId, record);
    this.byKey.set(record.idempotencyKey, record.reservationId);

    if (fault === "fail_after_apply") {
      throw new ProviderFaultError("reservation", "holdUnits", fault);
    }
    return { ...record };
  }

  reconcileByKey(idempotencyKey: string): ReservationRecord | null {
    const id = this.byKey.get(idempotencyKey);
    if (!id) return null;
    const rec = this.byId.get(id);
    return rec ? { ...rec } : null;
  }

  getById(reservationId: string): ReservationRecord | null {
    const rec = this.byId.get(reservationId);
    return rec ? { ...rec } : null;
  }

  releaseHold(reservationId: string): ReservationRecord {
    const fault = this.faults.consumeFault("releaseHold");
    if (fault === "fail_before_apply") {
      throw new ProviderFaultError("reservation", "releaseHold", fault);
    }
    const existing = this.byId.get(reservationId);
    if (!existing) {
      throw new Error(`Unknown reservation ${reservationId}`);
    }
    if (existing.status === "released") {
      if (fault === "fail_after_apply") {
        throw new ProviderFaultError("reservation", "releaseHold", fault);
      }
      return { ...existing };
    }
    this.inventory.applyRelease(existing.sku, existing.warehouseId, existing.quantity);
    const updated: ReservationRecord = { ...existing, status: "released" };
    this.byId.set(reservationId, updated);
    if (fault === "fail_after_apply") {
      throw new ProviderFaultError("reservation", "releaseHold", fault);
    }
    return { ...updated };
  }
}

export class DraftOrderService {
  private readonly byId = new Map<string, DraftOrderRecord>();
  private readonly byKey = new Map<string, string>();
  private readonly faults = new FaultInjector<"createDraftOrder" | "voidDraftOrder">();
  private seq = 0;

  constructor(private readonly reservations: ReservationService) {}

  injectNextFault(method: "createDraftOrder" | "voidDraftOrder", mode: FaultMode): void {
    this.faults.injectNextFault(method, mode);
  }

  createDraftOrder(input: CreateDraftOrderInput): DraftOrderRecord {
    const fault = this.faults.consumeFault("createDraftOrder");
    if (fault === "fail_before_apply") {
      throw new ProviderFaultError("draft_order", "createDraftOrder", fault);
    }
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new Error("Draft order quantity must be a positive integer");
    }
    if (input.idempotencyKey.trim().length === 0) {
      throw new Error("Draft order idempotencyKey must be non-empty");
    }

    const existingId = this.byKey.get(input.idempotencyKey);
    if (existingId) {
      const existing = this.byId.get(existingId);
      if (!existing) {
        throw new Error(`Corrupt draft order index for key ${input.idempotencyKey}`);
      }
      if (
        existing.supplierId !== input.supplierId ||
        existing.sku !== input.sku ||
        existing.quantity !== input.quantity ||
        existing.reservationId !== input.reservationId
      ) {
        throw new Error(
          `Idempotency key "${input.idempotencyKey}" already used with different draft order parameters`,
        );
      }
      if (fault === "fail_after_apply") {
        throw new ProviderFaultError("draft_order", "createDraftOrder", fault);
      }
      return { ...existing };
    }

    const hold = this.reservations.getById(input.reservationId);
    if (!hold || hold.status !== "active") {
      throw new Error(`Reservation ${input.reservationId} is missing or not active`);
    }
    if (hold.sku !== input.sku || hold.quantity !== input.quantity) {
      throw new Error(
        `Reservation ${input.reservationId} (${hold.sku} x${hold.quantity}) does not match order (${input.sku} x${input.quantity})`,
      );
    }

    this.seq += 1;
    const record: DraftOrderRecord = {
      orderId: `ord_${String(this.seq).padStart(4, "0")}`,
      idempotencyKey: input.idempotencyKey,
      supplierId: input.supplierId,
      sku: input.sku,
      quantity: input.quantity,
      reservationId: input.reservationId,
      status: "DRAFT",
    };
    this.byId.set(record.orderId, record);
    this.byKey.set(record.idempotencyKey, record.orderId);

    if (fault === "fail_after_apply") {
      throw new ProviderFaultError("draft_order", "createDraftOrder", fault);
    }
    return { ...record };
  }

  reconcileByKey(idempotencyKey: string): DraftOrderRecord | null {
    const id = this.byKey.get(idempotencyKey);
    if (!id) return null;
    const rec = this.byId.get(id);
    return rec ? { ...rec } : null;
  }

  voidDraftOrder(orderId: string): DraftOrderRecord {
    const fault = this.faults.consumeFault("voidDraftOrder");
    if (fault === "fail_before_apply") {
      throw new ProviderFaultError("draft_order", "voidDraftOrder", fault);
    }
    const existing = this.byId.get(orderId);
    if (!existing) {
      throw new Error(`Unknown draft order ${orderId}`);
    }
    const updated: DraftOrderRecord = { ...existing, status: "VOIDED" };
    this.byId.set(orderId, updated);
    if (fault === "fail_after_apply") {
      throw new ProviderFaultError("draft_order", "voidDraftOrder", fault);
    }
    return { ...updated };
  }
}

export class SupplierNotificationService {
  private readonly sent: SentEmailRecord[] = [];
  private readonly faults = new FaultInjector<"dispatchEmail">();
  private seq = 0;

  injectNextFault(method: "dispatchEmail", mode: FaultMode): void {
    this.faults.injectNextFault(method, mode);
  }

  dispatchEmail(input: DispatchEmailInput): SentEmailRecord {
    const fault = this.faults.consumeFault("dispatchEmail");
    if (fault === "fail_before_apply") {
      throw new ProviderFaultError("notifications", "dispatchEmail", fault);
    }
    this.seq += 1;
    const record: SentEmailRecord = {
      messageId: `msg_${String(this.seq).padStart(4, "0")}`,
      recipient: input.recipient,
      subject: input.subject,
      bodyDigest: input.bodyDigest,
    };
    this.sent.push(record);
    if (fault === "fail_after_apply") {
      throw new ProviderFaultError("notifications", "dispatchEmail", fault);
    }
    return { ...record };
  }

  listSent(): readonly SentEmailRecord[] {
    return this.sent.map((entry) => ({ ...entry }));
  }
}

export interface SyntheticSupplierSuite {
  readonly inventory: InventoryService;
  readonly reservation: ReservationService;
  readonly draftOrders: DraftOrderService;
  readonly notifications: SupplierNotificationService;
}

export function createSyntheticSupplierSuite(config: {
  readonly initialInventory: readonly StockSeed[];
}): SyntheticSupplierSuite {
  const inventory = new InventoryService(config.initialInventory);
  const reservation = new ReservationService(inventory);
  const draftOrders = new DraftOrderService(reservation);
  const notifications = new SupplierNotificationService();
  return { inventory, reservation, draftOrders, notifications };
}
