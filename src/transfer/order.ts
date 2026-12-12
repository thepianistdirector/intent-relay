import { releaseDigest, remedyText, type Remedy } from "./remedy.js";
import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import {
  canonicalizeJson, computeActionDigest, createApproval, verifyApproval, type ApprovalToken,
} from "../contracts/index.js";
import {
  HOLD_RESERVATION_CONTRACT as hold, CREATE_DRAFT_ORDER_CONTRACT as draft,
} from "../examples/supplier-order-contracts.js";
import { Provider, type Key, type Receipt } from "./providers.js";

export type Terms = { supplier: "North" | "West"; units: number; limit: number };
type State = Terms & {
  id: string;
  revision: number;
  price: number;
  confirmed: Key[];
  pending: Key | null;
  remedy?: Remedy;
  approval: { digest: string; tokens: ApprovalToken[] } | null;
};
type Fault = "none" | "lost" | "offline" | "before";
export type Decision = "operator" | "lookup" | "price" | "approve" | "ready" | "complete";
const usd = (cents: number) => "$" + (cents / 100).toFixed(2);

export function validateTerms(terms: Terms): void {
  if (terms.supplier !== "North" && terms.supplier !== "West") throw new Error("Unknown supplier");
  if (!Number.isSafeInteger(terms.units) || terms.units < 1 || terms.units > 50) throw new Error("Invalid units");
  if (!Number.isSafeInteger(terms.limit) || terms.limit < 1 || terms.limit > 100_000) throw new Error("Invalid cents");
}

function receipt(s: State, key: Key): Receipt {
  const line = { order: s.id, supplier: s.supplier, units: s.units, sku: "SKU-42" } as const;
  return key === "H42" ? { ...line, key } : { ...line, key, hold: "H42", price: s.price };
}

function actions(s: State) {
  return ([hold, draft] as const).map((contract, index) => {
    const reserve = index === 0;
    const args = { ...receipt(s, reserve ? "H42" : "D42"), ceiling: s.limit, quote: s.price };
    return { contract, action: {
      operationId: contract.id,
      target: { service: contract.service, resourceType: reserve ? "sku" : "supplier",
        resourceId: reserve ? "WH-AR-1/SKU-42" : s.supplier },
      args, preconditions: reserve
        ? { inventorySnapshotVersion: 1, minAvailableStock: s.units }
        : { reservationId: "H42", unitPrice: s.price },
    } };
  });
}

function preview(s: State, now: string) {
  const steps = actions(s);
  const digest = "sha256:" + createHash("sha256").update(canonicalizeJson({
    ...(s.remedy ? { remedy: s.remedy, release: releaseDigest(s.id) } : {}),
    revision: s.revision, actions: steps.map(a => computeActionDigest(a.contract, a.action)),
  })).digest("hex");
  const approval = s.approval;
  const allowed = approval?.digest === digest && steps.every((step, i) => {
    const token = approval.tokens[i];
    return token && verifyApproval({ ...step, approval: token, now }).valid;
  });
  const next: Key = s.confirmed.includes("H42") ? "D42" : "H42";
  const decision: Decision = s.remedy ? "operator" : s.pending ? "lookup" : s.confirmed.includes("D42") ? "complete"
    : s.price > s.limit ? "price" : allowed ? "ready" : "approve";
  const instructions = {
    operator: s.remedy ? remedyText(s.remedy) : "",
    lookup: `${s.pending} outcome unknown. Look up its receipt. Do not resend or release.`,
    price: "Price above your limit. Pause for a human decision. No further writes.",
    approve: "Current approval required. Review supplier, price and quantity before proceeding.",
    ready: `Approved. Next write: ${next}.`,
    complete: "Draft confirmed. Stop. No further write is needed.",
  };
  const summary = [
    `Fictional order · ${s.units} × SKU-42 for ${s.supplier} · WH-AR-1`,
    `Quote ${usd(s.price)} each · limit ${usd(s.limit)} each · total ${usd(s.price * s.units)}`,
    "H42 · inventory:reserve · release hold | D42 · orders:draft:write · void draft",
    `Confirmed: ${s.confirmed.join(", ") || "none"}. No email, payment or purchase.`,
    instructions[decision],
  ].join("\n");
  return { id: s.id, revision: s.revision, supplier: s.supplier, price: s.price, limit: s.limit, units: s.units,
    remedy: s.remedy ?? null, confirmed: [...s.confirmed], pending: s.pending, next, decision, summary, digest };
}

export type Review = ReturnType<typeof preview>;

/** One fictional order per trusted directory. Only local human controls call approve or edit. */
export class Order {
  readonly #journal: DatabaseSync;
  readonly #provider: Record<Key, Provider>;
  readonly #now: () => number;

  constructor(directory: string, now = Date.now) {
    this.#now = now;
    this.#journal = new DatabaseSync(join(directory, "review.db"));
    this.#journal.exec(`
      CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS events (detail TEXT NOT NULL);
    `);
    const initial: State = { id: randomUUID(), revision: 1, supplier: "North", units: 10,
      price: 1000, limit: 1200, pending: null, confirmed: [], approval: null };
    this.#journal.prepare("INSERT OR IGNORE INTO orders VALUES (1, ?)").run(JSON.stringify(initial));
    this.#provider = { H42: new Provider(directory, "H42"), D42: new Provider(directory, "D42") };
  }

  #state(): State {
    return JSON.parse(String(this.#journal.prepare("SELECT body FROM orders WHERE id=1").get()?.body));
  }

  #time() { return new Date(this.#now()).toISOString(); }

  #change<T>(fn: (s: State, log: (detail: string) => void) => T): T {
    this.#journal.exec("BEGIN IMMEDIATE");
    try {
      const state = this.#state();
      const result = fn(state, detail => {
        this.#journal.prepare("INSERT INTO events VALUES (?)").run(this.#time() + " " + detail);
      });
      this.#journal.prepare("UPDATE orders SET body=? WHERE id=1").run(JSON.stringify(state));
      this.#journal.exec("COMMIT");
      return result;
    } catch (error) {
      this.#journal.exec("ROLLBACK");
      throw error;
    }
  }

  inspect(): Review { return preview(this.#state(), this.#time()); }
  history() { return { holds: this.#provider.H42.history(), drafts: this.#provider.D42.history() }; }
  audit() { return this.#journal.prepare("SELECT detail FROM events ORDER BY rowid").all().map(r => String(r.detail)); }

  edit(patch: Partial<Terms>, expected: number | Review = this.inspect().revision): void {
    this.#change((s, log) => {
      const current = preview(s, this.#time());
      if (typeof expected === "number" ? s.revision !== expected :
          current.digest !== expected.digest || current.decision !== expected.decision ||
          current.pending !== expected.pending || current.confirmed.join() !== expected.confirmed.join()) {
        throw new Error("Stale edit");
      }
      if (s.remedy || s.pending || s.confirmed.includes("D42")) throw new Error("Resolve the pending or completed order first");
      if (Object.keys(patch).some(k => !["supplier", "units", "limit"].includes(k))) throw new Error("Invalid edit");
      const terms = { ...s, ...patch };
      validateTerms(terms);
      if (s.confirmed.length && (terms.supplier !== s.supplier || terms.units !== s.units)) {
        throw new Error("Confirmed hold locks supplier and units");
      }
      s.supplier = terms.supplier;
      s.units = terms.units;
      s.limit = terms.limit;
      s.revision++;
      s.approval = null;
      log(`Edited · ${s.supplier} · ${s.units} units · limit ${usd(s.limit)}. Prior approval void.`);
    });
  }

  quote(price: number): void {
    this.#change((s, log) => {
      validateTerms({ ...s, limit: price });
      if (s.remedy || s.confirmed.includes("D42") || s.pending === "D42") throw new Error("Draft terms are frozen");
      log(`Quote changed ${usd(s.price)} → ${usd(price)}. Prior approval void.`);
      s.price = price;
      s.revision++;
      s.approval = null;
    });
  }

  approve(digest: string): void {
    this.#change((s, log) => {
      const review = preview(s, this.#time());
      if (digest !== review.digest) throw new Error("stale preview");
      if (review.decision !== "approve") throw new Error("Cannot approve: " + review.decision);
      const approvedAt = this.#time();
      const expiresAt = new Date(Date.parse(approvedAt) + 600_000).toISOString();
      s.approval = { digest, tokens: actions(s).map(step => createApproval({ ...step, approvedAt, expiresAt,
        approvedBy: "local-buyer", grantedPermissions: step.contract.requiredPermissions })) };
      log(`Local buyer approved ${digest} until ${expiresAt} · ${s.supplier} at ${usd(s.price)}`);
    });
  }

  // Import a fixed, fictional prior commitment, never initiate workshop work.
  simulateCut(): void {
    this.#change((s, log) => {
      if (s.remedy || s.pending || s.confirmed.join() !== "H42") throw new Error("Expected one confirmed hold");
      s.remedy = "cut";
      s.approval = null;
      s.revision++;
      log("External workshop receipt C42 · cut already accepted · irreversible. Supplier unavailable.");
    });
  }

  requestRelease(digest: string): void {
    this.#change((s, log) => {
      if (s.remedy !== "cut" || preview(s, this.#time()).digest !== digest) throw new Error("Stale release request");
      this.#provider.H42.record(s.id, "requested");
      s.remedy = "requested";
      s.revision++;
      log("Local buyer requested H42 release · " + digest + " · awaiting R42");
    });
  }

  simulateRelease(): void {
    this.#change((s, log) => {
      if (s.remedy !== "requested") throw new Error("Expected a pending release request");
      const inventory = this.#provider.H42;
      inventory.record(s.id, "released");
      if (!inventory.released(s.id)) throw new Error("Release unconfirmed");
      s.remedy = "released";
      s.revision++;
      log("R42 confirmed H42 release only. C42 still requires human review.");
    });
  }

  // Commit pending intent before the provider call. A crash rolls back only
  // the second journal transaction. Another process must resolve pending first.
  advance(fault: Fault = "none", afterApply?: (key: Key) => void): Review {
    const intent = this.#change((s, log) => {
      const review = preview(s, this.#time());
      if (s.pending) return { key: s.pending, send: false };
      if (review.decision === "operator") throw new Error("Review the unresolved incident");
      if (review.decision === "complete") return;
      if (review.decision !== "ready") throw new Error("Current approval required: " + review.decision);
      if (fault === "before") { log("Transport timeout before submission. No write."); return; }
      s.pending = review.next;
      log(`${s.pending} submitting · ${review.digest}`);
      return { key: s.pending, send: true };
    });
    if (!intent) return this.inspect();
    this.#change((s, log) => {
      const { key, send } = intent;
      if (s.pending !== key) return;
      const service = this.#provider[key];
      const expected = receipt(s, key);
      if (send) {
        const ready = preview({ ...s, pending: null }, this.#time());
        if (ready.decision !== "ready") {
          log(key + " stopped before submission. Review again.");
          s.pending = null;
          return;
        }
        if (key === "D42") {
          const prior = this.#provider.H42.find(s.id);
          if (!prior || canonicalizeJson(prior) !== canonicalizeJson(receipt(s, "H42"))) {
            throw new Error("Active reservation required");
          }
        }
        service.apply(expected);
        afterApply?.(key);
        if (fault === "lost") { log(key + " reply lost. Outcome unknown."); return; }
      }
      if (fault === "offline") { log(key + " lookup unavailable. Ask an operator."); return; }
      const found = service.find(s.id);
      if (!found || canonicalizeJson(found) !== canonicalizeJson(expected)) {
        log(key + " no matching receipt. Do not retry. Ask an operator.");
        return;
      }
      s.confirmed.push(key);
      s.pending = null;
      log(`${key} confirmed by ${send ? "receipt" : "lookup"} · ${found.supplier} · ${found.units} units`);
    });
    return this.inspect();
  }

  close(): void {
    this.#journal.close();
    this.#provider.H42.close();
    this.#provider.D42.close();
  }
}

/** A reader has no provider handles and never initializes a missing workspace. */
export function readReview(directory: string): Review {
  const db = new DatabaseSync(join(directory, "review.db"), { readOnly: true });
  try {
    const row = db.prepare("SELECT body FROM orders WHERE id=1").get();
    if (!row) throw new Error("Order unavailable");
    return preview(JSON.parse(String(row.body)), new Date().toISOString());
  } finally { db.close(); }
}
