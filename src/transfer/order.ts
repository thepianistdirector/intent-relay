import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { existsSync, unlinkSync, writeFileSync } from "node:fs";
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
  approvalGeneration?: number;
  price: number;
  confirmed: Key[];
  // Missing on older journals, which can be looked up but never resubmitted.
  attempt?: string;
  pending: Key | null;
  approval: { digest: string; tokens: ApprovalToken[] } | null;
};
type Fault = "none" | "lost" | "offline" | "before";
export type Decision = "lookup" | "price" | "approve" | "ready" | "complete";
const usd = (cents: number) => "$" + (cents / 100).toFixed(2);

function validateCents(value: number): void {
  if (!Number.isSafeInteger(value) || value < 1 || value > 100_000) throw new Error("Invalid cents");
}

export function validateTerms(terms: Terms): void {
  if (terms.supplier !== "North" && terms.supplier !== "West") throw new Error("Unknown supplier");
  if (!Number.isSafeInteger(terms.units) || terms.units < 1 || terms.units > 50) throw new Error("Invalid units");
  validateCents(terms.limit);
}

function validateJournal(s: State): void {
  validateTerms(s);
  validateCents(s.price);
  const steps = ["H42", "D42"];
  if (typeof s.id !== "string" || !s.id || !Number.isSafeInteger(s.revision) || s.revision < 1 ||
      !Array.isArray(s.confirmed) || s.confirmed.length > steps.length ||
      s.confirmed.some((key, index) => key !== steps[index]) ||
      (s.pending !== null && (s.confirmed.length === steps.length || s.pending !== steps[s.confirmed.length]))) {
    throw new Error("Invalid order journal");
  }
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
  validateJournal(s);
  const steps = actions(s);
  const digest = "sha256:" + createHash("sha256").update(canonicalizeJson({
    revision: s.revision, actions: steps.map(a => computeActionDigest(a.contract, a.action)),
  })).digest("hex");
  const approval = s.approval;
  const allowed = approval?.digest === digest && steps.every((step, i) => {
    const token = approval.tokens[i];
    return token && verifyApproval({ ...step, approval: token, now }).valid;
  });
  const next: Key = s.confirmed.includes("H42") ? "D42" : "H42";
  const decision: Decision = s.pending ? "lookup" : s.confirmed.includes("D42") ? "complete"
    : s.price > s.limit ? "price" : allowed ? "ready" : "approve";
  const instructions = {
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
  return { id: s.id, approvalGeneration: s.approvalGeneration ?? 0, revision: s.revision, supplier: s.supplier, price: s.price, limit: s.limit, units: s.units,
    confirmed: [...s.confirmed], pending: s.pending, next, decision, summary, digest };
}

export type Review = ReturnType<typeof preview>;

/** One fictional order per trusted directory. Only local human controls call approve or edit. */
export class Order {
  readonly #journal: DatabaseSync;
  readonly #provider: Record<Key, Provider>;
  readonly #now: () => number;

  static create(directory: string, now = Date.now) {
    return new Order(directory, now, "create");
  }

  constructor(directory: string, now = Date.now, mode: "open" | "create" = "open") {
    this.#now = now;
    const files = ["review.db", "inventory.db", "orders.db"].map(name => join(directory, name));
    const created: string[] = [];
    const handles: (DatabaseSync | Provider)[] = [];
    try {
      if (mode === "create") {
        if (files.some(path => existsSync(path))) throw new Error("Workspace already exists");
        for (const path of files) {
          writeFileSync(path, "", { flag: "wx", mode: 0o600 });
          created.push(path);
        }
      } else if (!files.every(path => existsSync(path))) {
        throw new Error("Incomplete buyer workspace");
      }
      this.#journal = new DatabaseSync(join(directory, "review.db"));
      handles.push(this.#journal);
      const inventory = new Provider(directory, "H42", mode === "create");
      handles.push(inventory);
      const orders = new Provider(directory, "D42", mode === "create");
      handles.push(orders);
      this.#provider = { H42: inventory, D42: orders };
      if (mode === "create") {
        this.#journal.exec(`
          CREATE TABLE orders (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
          CREATE TABLE events (detail TEXT NOT NULL);
        `);
        const initial: State = { id: randomUUID(), revision: 1, supplier: "North", units: 10,
          price: 1000, limit: 1200, pending: null, confirmed: [], approval: null };
        this.#journal.prepare("INSERT INTO orders VALUES (1, ?)").run(JSON.stringify(initial));
      }
      // Serialize against writers while comparing independent stores. Only a pending
      // submission can legitimately have a provider receipt ahead of the journal.
      this.#journal.exec("BEGIN IMMEDIATE");
      const state = this.#state();
      validateJournal(state);
      for (const key of ["H42", "D42"] as const) {
        const records = this.#provider[key].history();
        if (records.length > 1 || records.length < Number(state.confirmed.includes(key)) ||
            records.some(row => (!state.confirmed.includes(key) && state.pending !== key) ||
              canonicalizeJson(row) !== canonicalizeJson(receipt(state, key)))) {
          throw new Error("Provider history conflicts with journal");
        }
      }
      this.#journal.exec("COMMIT");
    } catch (error) {
      for (const handle of handles.reverse()) handle.close();
      for (const path of created) unlinkSync(path);
      throw error;
    }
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
      validateJournal(state);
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

  // Serialize all three reads against the journal lock held by every sender.
  auditSnapshot() {
    this.#journal.exec("BEGIN IMMEDIATE");
    try {
      const snapshot = { ...this.history(), events: this.audit() };
      this.#journal.exec("COMMIT");
      return snapshot;
    } catch (error) {
      this.#journal.exec("ROLLBACK");
      throw error;
    }
  }

  edit(patch: Partial<Terms>, expected: number | Review = this.inspect().revision): void {
    this.#change((s, log) => {
      const current = preview(s, this.#time());
      if (typeof expected === "number" ? s.revision !== expected :
          current.approvalGeneration !== expected.approvalGeneration ||
          current.digest !== expected.digest || current.decision !== expected.decision ||
          current.pending !== expected.pending || current.confirmed.join() !== expected.confirmed.join()) {
        throw new Error("Stale edit");
      }
      if (s.pending || s.confirmed.includes("D42")) throw new Error("Resolve the pending or completed order first");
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
      validateCents(price);
      if (s.confirmed.includes("D42") || s.pending === "D42") throw new Error("Draft terms are frozen");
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
      s.approvalGeneration = (s.approvalGeneration ?? 0) + 1;
      s.approval = { digest, tokens: actions(s).map(step => createApproval({ ...step, approvedAt, expiresAt,
        approvedBy: "local-buyer", grantedPermissions: step.contract.requiredPermissions })) };
      log(`Local buyer approved ${digest} until ${expiresAt} · ${s.supplier} at ${usd(s.price)}`);
    });
  }

  // Commit pending intent before the provider call. A crash rolls back only
  // the second journal transaction. Another process must resolve pending first.
  advance(fault: Fault = "none", afterApply?: (key: Key) => void): Review {
    const intent = this.#change((s, log) => {
      const review = preview(s, this.#time());
      if (s.pending) return { key: s.pending, attempt: s.attempt, send: false };
      if (fault === "offline") throw new Error("Offline is only for a pending lookup");
      if (review.decision === "complete") return;
      if (review.decision !== "ready") throw new Error("Current approval required: " + review.decision);
      if (fault === "before") { log("Transport timeout before submission. No write."); return; }
      s.pending = review.next;
      s.attempt = randomUUID();
      log(`${s.pending} submitting · ${review.digest}`);
      return { key: s.pending, attempt: s.attempt, send: true };
    });
    if (!intent) return this.inspect();
    this.#change((s, log) => {
      const { key, send } = intent;
      // A peer may have resolved absence and started a new attempt for the same key.
      if (s.pending !== key || s.attempt !== intent.attempt) return;
      const service = this.#provider[key];
      const expected = receipt(s, key);
      if (send) {
        const ready = preview({ ...s, pending: null }, this.#time());
        if (ready.decision !== "ready") {
          log(key + " stopped before submission. Review again.");
          s.pending = null;
          delete s.attempt;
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
      // A successful keyed lookup in this synchronous fixture is authoritative.
      // A timeout or a conflicting receipt never enters this branch.
      if (found === undefined && !send) {
        s.pending = null;
        delete s.attempt;
        s.approval = null;
        s.revision++;
        log(key + " confirmed absent by provider. Fresh approval required.");
        return;
      }
      if (!found || canonicalizeJson(found) !== canonicalizeJson(expected)) {
        log(key + " no matching receipt. Do not retry. Ask an operator.");
        return;
      }
      s.confirmed.push(key);
      s.pending = null;
      delete s.attempt;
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
