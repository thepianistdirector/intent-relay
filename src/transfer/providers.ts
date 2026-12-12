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

  // Independent fictional provider records. A request alone never proves release.
  record(order: string, event: "requested" | "released"): void {
    if (this.key !== "H42" || !this.find(order)) throw new Error("Missing hold");
    this.#db.exec("CREATE TABLE IF NOT EXISTS releases (id TEXT, event TEXT, PRIMARY KEY(id, event))");
    if (event === "released" && !this.#db.prepare("SELECT 1 FROM releases WHERE id=? AND event='requested'").get(order)) {
      throw new Error("Missing request");
    }
    this.#db.prepare("INSERT OR IGNORE INTO releases VALUES (?, ?)").run(order, event);
  }

  releaseStatus(order: string): "requested" | "released" | null {
    if (!this.#db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='releases'").get()) return null;
    const events = this.#db.prepare("SELECT event FROM releases WHERE id=?").all(order);
    if (!events.length) return null;
    if (!events.some(row => row.event === "requested")) throw new Error("Missing request");
    return events.some(row => row.event === "released") ? "released" : "requested";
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
