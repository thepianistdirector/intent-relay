import type { InventoryService } from "./inventory.js";

export interface Hold {
  readonly id: string;
  readonly sku: string;
  readonly qty: number;
  readonly key: string;
  readonly released: boolean;
}

/** Provider-side keys survive lost responses for the lifetime of this fixture. */
export class ReservationService {
  readonly #inventory: InventoryService;
  readonly #byKey = new Map<string, Hold>();

  constructor(inventory: InventoryService) {
    this.#inventory = inventory;
  }

  findByKey(key: string): Hold | undefined {
    return this.#byKey.get(key);
  }

  hold(sku: string, qty: number, key: string, expectedVersion?: number): Hold {
    if (!key.trim()) throw new Error("empty idempotency key");
    if (!Number.isSafeInteger(qty) || qty <= 0) throw new RangeError("invalid quantity");
    // The original hold advanced the stock version. Resolve duplicate delivery
    // before checking the version for a new write, including after release.
    const existing = this.findByKey(key);
    if (existing) {
      if (existing.sku !== sku || existing.qty !== qty) throw new Error("idempotency key conflict");
      return existing;
    }
    const version = expectedVersion ?? this.#inventory.getStock(sku).version;
    this.#inventory.adjust(sku, -qty, version);
    const record = Object.freeze({ id: `hold-${this.#byKey.size + 1}`, sku, qty, key, released: false });
    this.#byKey.set(key, record);
    return record;
  }

  release(holdId: string): Hold {
    const record = this.snapshot().find(hold => hold.id === holdId);
    if (!record) throw new Error(`unknown hold: ${holdId}`);
    if (record.released) return record;
    const { version } = this.#inventory.getStock(record.sku);
    this.#inventory.adjust(record.sku, record.qty, version);
    const released = Object.freeze({ ...record, released: true });
    this.#byKey.set(record.key, released);
    return released;
  }

  snapshot(): readonly Hold[] {
    return [...this.#byKey.values()];
  }
}
