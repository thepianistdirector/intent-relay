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
    if (create) this.#db.exec("CREATE TABLE effects (id TEXT PRIMARY KEY, receipt TEXT NOT NULL)");
  }

  find(order: string): Receipt | undefined {
    const row = this.#db.prepare("SELECT receipt FROM effects WHERE id = ?").get(order);
    return row && JSON.parse(String(row.receipt));
  }

  apply(receipt: Receipt): void {
    if (receipt.key !== this.key) throw new Error("Wrong provider");
    const body = canonicalizeJson(receipt);
    this.#db.prepare("INSERT INTO effects VALUES (?, ?) ON CONFLICT(id) DO NOTHING").run(receipt.order, body);
    const saved = this.find(receipt.order);
    if (!saved || canonicalizeJson(saved) !== body) throw new Error("Provider key conflict");
  }

  history(): Receipt[] {
    return this.#db.prepare("SELECT receipt FROM effects ORDER BY rowid").all().map(r => JSON.parse(String(r.receipt)));
  }

  close(): void { this.#db.close(); }
}
