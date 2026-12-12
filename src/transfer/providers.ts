import { DatabaseSync } from "node:sqlite";
import { dirname, join } from "node:path";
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

  // Both sides of the fixture take the inventory lock first, then access orders.
  // A killed worker releases the lock. The draft receipt survives in its own store.
  #inventoryWrite(run: () => void): void {
    if (this.key !== "H42") throw new Error("Expected inventory");
    this.#db.exec("BEGIN IMMEDIATE");
    try {
      run();
      this.#db.exec("COMMIT");
    } catch (error) {
      this.#db.exec("ROLLBACK");
      throw error;
    }
  }

  withActiveHold(expected: Receipt, submit: () => void): void {
    this.#inventoryWrite(() => {
      const hold = this.find(expected.order);
      if (!hold || canonicalizeJson(hold) !== canonicalizeJson(expected) || this.releaseStatus(expected.order)) {
        throw new Error("Active reservation required");
      }
      submit();
    });
  }

  record(order: string, event: "requested" | "released"): void {
    this.#inventoryWrite(() => {
      if (!this.find(order)) throw new Error("Missing hold");
      // Resolve the sibling from the open file even if the caller changed directories.
      const path = this.#db.prepare("SELECT file FROM pragma_database_list WHERE name='main'").get()?.file;
      if (typeof path !== "string" || !path) throw new Error("Inventory store unavailable");
      const drafts = new DatabaseSync(join(dirname(path), "orders.db"), { readOnly: true });
      try {
        if (drafts.prepare("SELECT 1 FROM effects LIMIT 1").get()) throw new Error("Draft already exists");
      } finally { drafts.close(); }
      const current = this.releaseStatus(order);
      if (event === "released" && !current) throw new Error("Missing request");
      this.#db.exec("CREATE TABLE IF NOT EXISTS releases (id TEXT, event TEXT, PRIMARY KEY(id, event))");
      this.#db.prepare("INSERT OR IGNORE INTO releases VALUES (?, ?)").run(order, event);
    });
  }

  releaseStatus(order: string): "requested" | "released" | null {
    if (!this.#db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='releases'").get()) return null;
    const events = this.#db.prepare("SELECT id, event FROM releases ORDER BY rowid").all();
    const phases = ["requested", "released"] as const;
    if (events.length > phases.length || events.some((row, i) => row.id !== order || row.event !== phases[i])) {
      throw new Error("Invalid release history. Ask an operator to check R42.");
    }
    return phases[events.length - 1] ?? null;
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
