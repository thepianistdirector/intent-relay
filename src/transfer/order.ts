import { releaseAction, releaseRequest, remedyText, type Remedy } from "./remedy.js";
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
  remedy?: Remedy;
  releaseApproval?: ApprovalToken;
  releaseAttempt?: string;
  releaseIntent?: "requested" | "released";
  approval: { digest: string; tokens: ApprovalToken[] } | null;
};
type Fault = "none" | "lost" | "offline" | "before";
export type Decision = "operator" | "lookup" | "price" | "approve" | "ready" | "complete";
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
    ...(s.remedy ? { remedy: s.remedy, release: computeActionDigest(releaseRequest, releaseAction(s.id)) } : {}),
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
  return { id: s.id, approvalGeneration: s.approvalGeneration ?? 0, revision: s.revision, supplier: s.supplier, price: s.price, limit: s.limit, units: s.units,
    confirmed: [...s.confirmed], pending: s.pending, next, decision, summary, digest };
}

function reviewWithRemedy(s: State, now: string) {
  return { ...preview(s, now), remedy: s.remedy ?? null };
}

export type Review = ReturnType<typeof reviewWithRemedy>;

/** One fictional order per trusted directory. Only local human controls call approve or edit. */
export class Order {
  #opening = true;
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
    const state: State = JSON.parse(String(this.#journal.prepare("SELECT body FROM orders WHERE id=1").get()?.body));
    if (this.#opening) {
      this.#opening = false;
      this.#checkRelease(state, "open");
    }
    return state;
  }

  #time() { return new Date(this.#now()).toISOString(); }

  #change<T>(fn: (s: State, log: (detail: string) => void) => T, attempt?: string): T {
    this.#journal.exec("BEGIN IMMEDIATE");
    try {
      const state = this.#state();
      this.#checkRelease(state, "change", attempt);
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

  inspect(): Review {
    const state = this.#state();
    this.#checkRelease(state, "review");
    return reviewWithRemedy(state, this.#time());
  }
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
      validateCents(price);
      if (s.confirmed.includes("D42") || s.pending === "D42") throw new Error("Draft terms are frozen");
      if (s.remedy) throw new Error("Resolve the incident before changing a quote");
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

  #checkRelease(state: State, mode: "open" | "review" | "change", attempt?: string): void {
    if (state.releaseIntent && mode !== "open" && (!attempt || attempt !== state.releaseAttempt)) {
      throw new Error("Buyer must reopen to reconcile R42");
    }

    const status = this.#provider.H42.releaseStatus(state.id);
    if (state.remedy === "outside" || (!state.remedy && status)) {
      // This evidence does not imply a workshop cut or a locally approved release.
      if (mode === "change" || (mode === "review" && (state.pending || state.confirmed.join() !== "H42"))) {
        throw new Error("Outside release. Active reservation unverified. Ask an operator to check R42.");
      }
      if (!state.remedy) {
        state.remedy = "outside";
        state.approval = null;
        state.revision++;
        if (mode === "open") this.#recordRecovery(state, "Outside release · " + status + ". Operator review required.");
      }
      return;
    }

    const previous = state.remedy === "cut" ? null : state.remedy ?? null;
    if (status !== previous && status !== state.releaseIntent) throw new Error("Conflicting release history. Ask an operator.");
    if (mode === "open" && state.releaseIntent) {
      // Only the buyer reopening under the journal lock can clear an interrupted intent.
      const applied = status === state.releaseIntent;
      if (applied && status) state.remedy = status;
      delete state.releaseIntent;
      delete state.releaseAttempt;
      delete state.releaseApproval;
      state.revision++;
      this.#recordRecovery(state, applied ? "R42 recovered " + status : "R42 attempt absent. Review again.");
    }
  }

  #recordRecovery(state: State, detail: string) {
    this.#journal.prepare("INSERT INTO events VALUES (?)").run(this.#time() + " " + detail);
    this.#journal.prepare("UPDATE orders SET body=? WHERE id=1").run(JSON.stringify(state));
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

  approveRelease(digest: string, grantedPermissions: string[]): void {
    this.#change((s, log) => {
      if (s.remedy !== "cut" || s.releaseIntent || preview(s, this.#time()).digest !== digest) {
        throw new Error("Stale release request");
      }
      const approvedAt = this.#time();
      s.releaseApproval = createApproval({
        contract: releaseRequest, action: releaseAction(s.id), grantedPermissions, approvedAt,
        approvedBy: "local-buyer", expiresAt: new Date(Date.parse(approvedAt) + 600_000).toISOString(),
      });
      log("Local buyer approved inventory:release · " + digest + " until " + s.releaseApproval.expiresAt);
    });
  }

  #verifyRelease(s: State, digest: string): void {
    if (s.remedy !== "cut" || preview(s, this.#time()).digest !== digest) throw new Error("Stale release request");
    if (!s.releaseApproval) throw new Error("Separate release approval required");
    const result = verifyApproval({ contract: releaseRequest, action: releaseAction(s.id),
      approval: s.releaseApproval, now: this.#time() });
    if (!result.valid) throw new Error("Release approval rejected · " + result.reason);
  }

  requestRelease(digest: string): void { this.#release("requested", digest); }
  simulateRelease(): void { this.#release("released", ""); }

  #release(event: "requested" | "released", digest: string): void {
    const attempt = randomUUID();
    this.#change((s, log) => {
      if (event === "requested") this.#verifyRelease(s, digest);
      else if (s.remedy !== "requested") throw new Error("Expected a pending release request");
      s.releaseIntent = event;
      s.releaseAttempt = attempt;
      log("R42 intent · " + event);
    });
    this.#change((s, log) => {
      if (s.releaseIntent !== event) throw new Error("Release intent changed");
      if (event === "requested") this.#verifyRelease(s, digest);
      const inventory = this.#provider.H42;
      inventory.record(s.id, event);
      if (inventory.releaseStatus(s.id) !== event) throw new Error("Release outcome uncertain");
      s.remedy = event;
      delete s.releaseIntent;
      delete s.releaseAttempt;
      delete s.releaseApproval;
      s.revision++;
      log(event === "requested" ? "Local buyer requested H42 release · " + digest + " · awaiting R42"
        : "R42 confirmed H42 release only. C42 still requires human review.");
    }, attempt);
  }

  // Commit pending intent before the provider call. A crash rolls back only
  // the second journal transaction. Another process must resolve pending first.
  advance(fault: Fault = "none", afterApply?: (key: Key) => void): Review {
    const intent = this.#change((s, log) => {
      const review = preview(s, this.#time());
      if (s.pending) return { key: s.pending, attempt: s.attempt, send: false };
      if (fault === "offline") throw new Error("Offline is only for a pending lookup");
      if (review.decision === "complete") return;
      if (review.decision === "operator") throw new Error("Review the unresolved incident");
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
          this.#provider.H42.withActiveHold(receipt(s, "H42"), () => service.apply(expected));
        } else {
          service.apply(expected);
        }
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
    const state: State = JSON.parse(String(row.body));
    validateJournal(state);
    if (state.releaseIntent) throw new Error("Buyer must reopen to reconcile R42");
    if (state.remedy === "outside" && (state.pending || state.confirmed.join() !== "H42")) {
      throw new Error("Outside release conflicts with the journal. Ask an operator.");
    }
    return reviewWithRemedy(state, new Date().toISOString());
  } finally { db.close(); }
}
