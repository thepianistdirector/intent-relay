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
  constructor(directory: string, readonly key: Key) {
    this.#db = new DatabaseSync(join(directory, key === "H42" ? "inventory.db" : "orders.db"));
    this.#db.exec("CREATE TABLE IF NOT EXISTS effects (id TEXT PRIMARY KEY, receipt TEXT NOT NULL)");
  }

  // Independent fictional provider records. A request alone never proves release.
  record(order: string, event: "requested" | "released"): void {
    if (this.key !== "H42" || !this.find(order)) throw new Error("Missing hold");
    this.#db.exec("CREATE TABLE IF NOT EXISTS releases (id TEXT, event TEXT, PRIMARY KEY(id, event))");
    if (event === "released" && !this.#db.prepare("SELECT 1 FROM releases WHERE id=? AND event='requested'").get(order)) {
      throw new Error("Missing request");
    }
    this.#db.prepare("INSERT OR IGNORE INTO releases VALUES (?, ?)").run(order, event);
  }

  released(order: string): boolean {
    return !!this.#db.prepare("SELECT 1 FROM releases WHERE id=? AND event='released'").get(order);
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
