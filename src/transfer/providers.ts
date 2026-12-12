import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { canonicalizeJson } from "../contracts/index.js";

export type Key = "H42" | "D42";
export type Receipt = {
  order: string;
  supplier: "North" | "West";
  units: number;
  sku: "SKU-42";
  key: Key;
  price?: number;
  hold?: "H42";
};

/** A separate durable, fictional service per operation. No local journal access. */
export class Provider {
  readonly #db: DatabaseSync;
  constructor(directory: string, readonly key: Key, create = false) {
    this.#db = new DatabaseSync(join(directory, key === "H42" ? "inventory.db" : "orders.db"));
    try {
      if (create) this.#db.exec("CREATE TABLE effects (id TEXT PRIMARY KEY, receipt TEXT NOT NULL)");
    } catch (error) {
      this.#db.close();
      throw error;
    }
  }

  find(order: string): Receipt | undefined {
    // A keyed miss alone is insufficient in this single-order fixture.
    const rows = this.history();
    if (rows.some(row => row.order !== order)) throw new Error("Unexpected provider order");
    return rows[0];
  }

  apply(receipt: Receipt): void {
    if (receipt.key !== this.key) throw new Error("Wrong provider");
    const body = canonicalizeJson(receipt);
    this.find(receipt.order);
    this.#db.prepare("INSERT INTO effects VALUES (?, ?) ON CONFLICT(id) DO NOTHING").run(receipt.order, body);
    const saved = this.find(receipt.order);
    if (!saved || canonicalizeJson(saved) !== body) throw new Error("Provider key conflict");
  }

  history(): Receipt[] {
    return this.#db.prepare("SELECT id, receipt FROM effects ORDER BY rowid").all().map(row => {
      const receipt: Receipt = JSON.parse(String(row.receipt));
      if (row.id !== receipt.order || receipt.key !== this.key) throw new Error("Provider receipt key mismatch");
      return receipt;
    });
  }

  close(): void { this.#db.close(); }
}
