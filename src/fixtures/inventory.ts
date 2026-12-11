export interface Stock {
  readonly stock: number;
  readonly version: number;
}

function checked(stock: number, version: number): Stock {
  if (!Number.isSafeInteger(stock) || stock < 0) throw new RangeError("invalid or insufficient stock");
  return Object.freeze({ stock, version });
}

/** One synchronous provider. Each SKU has its own version, starting at 1. */
export class InventoryService {
  readonly #records = new Map<string, Stock>();

  constructor(initial: Readonly<Record<string, number>>) {
    for (const [sku, amount] of Object.entries(initial)) {
      if (!sku.trim()) throw new Error("empty sku");
      this.#records.set(sku, checked(amount, 1));
    }
  }

  getStock(sku: string): Stock {
    const current = this.#records.get(sku);
    if (!current) throw new Error(`unknown sku: ${sku}`);
    return current;
  }

  adjust(sku: string, delta: number, expectedVersion: number): Stock {
    const current = this.getStock(sku);
    if (current.version !== expectedVersion) throw new Error(`stale version for ${sku}`);
    if (!Number.isSafeInteger(delta)) throw new RangeError("invalid stock adjustment");
    const updated = checked(current.stock + delta, current.version + 1);
    this.#records.set(sku, updated);
    return updated;
  }

  snapshot(): Record<string, Stock> {
    return Object.fromEntries(this.#records);
  }
}
