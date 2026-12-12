import { InventoryService, ReservationService, type Hold } from "../fixtures/index.js";
import { RunLog } from "../engine/run-log.js";
import { approvePlan, verifyPlanApproval, type PlanApproval } from "../plan/approval.js";
import { computePlanDigest, type Plan } from "../plan/plan.js";
import {
  CHECK_STOCK_CONTRACT as read, HOLD_RESERVATION_CONTRACT as reserve,
  CREATE_DRAFT_ORDER_CONTRACT as draft,
} from "../examples/supplier-order-contracts.js";

type Phase = "review" | "unsent" | "ambiguous" | "waiting" | "partial" | "complete" | "closed";
type Supplier = "north" | "west";
interface Draft {
  id: string;
  supplier: Supplier;
  qty: number;
  holdId: string;
  status: "draft" | "void";
}

const sku = "SKU-42";
const warehouse = "WH-AR-1";
const holdKey = "H42";
const draftId = "D42";
const editUsage = "Usage: edit <1-50> <north|west>";
const runUsage = "Usage: run [before|lost|unknown|refused|stale]";

/** One interactive order in a new, isolated provider world. No network or restart support. */
export class Rehearsal {
  readonly #inventory = new InventoryService({ [sku]: 50 });
  readonly #reservations = new ReservationService(this.#inventory);
  readonly #log: RunLog;
  readonly #now: () => number;
  #phase: Phase = "review";
  #qty = 10;
  #supplier: Supplier = "north";
  #approval: PlanApproval | undefined;
  #needsAudit = false;
  #draft: Draft | null = null;
  #decision = 0;
  #stockReads = 0;
  #edited = false;
  #lookupUnavailable = false;
  #draftRefused = false;

  constructor(log: RunLog, now = Date.now) {
    if (log.read().events.length) throw new Error("Use an empty log for each rehearsal");
    this.#log = log;
    this.#now = now;
  }

  snapshot() {
    return {
      ...this.#inventory.getStock(sku), holds: this.#reservations.snapshot(),
      draft: this.#draft && { ...this.#draft },
    };
  }

  #plan(): Plan {
    const line = { sku, warehouse, qty: this.#qty };
    return { id: "order-42", steps: [
      { id: "stock", contract: read, dependsOn: [], action: {
        operationId: read.id, target: { service: read.service, resourceType: "sku", resourceId: sku },
        args: { warehouse }, preconditions: {},
      } },
      { id: "hold", contract: reserve, dependsOn: ["stock"], action: {
        operationId: reserve.id, target: { service: reserve.service, resourceType: "sku_hold", resourceId: sku },
        args: { ...line, key: holdKey }, preconditions: { inventorySnapshotVersion: 1, minAvailableStock: this.#qty },
      } },
      { id: "draft", contract: draft, dependsOn: ["hold"], action: {
        operationId: draft.id, target: { service: draft.service, resourceType: "supplier", resourceId: this.#supplier },
        args: { ...line, draftId }, preconditions: { reservationId: "hold-1" },
      } },
    ] };
  }

  #preview(): string {
    const plan = this.#plan();
    const destination = this.#supplier === "north" ? "North Supply" : "West Supply";
    return [
      `LOCAL ONLY · ${plan.id} · ${this.#phase} · No email or purchase`,
      `1  Read ${warehouse} / ${sku} · require v1 and at least ${this.#qty} available`,
      `2  Hold ${this.#qty} units · 50 → ${50 - this.#qty} · key ${holdKey} · release to restore`,
      `3  Prepare ${draftId} for ${destination} (${this.#supplier}) against hold-1 · void to cancel`,
      ...plan.steps.map(({ id, action, contract }) =>
        `   ${id} · ${action.target.service}/${action.target.resourceId} · ${contract.requiredPermissions.join(", ")}`),
      "Lost reply? Check H42 first. If the draft fails, use undo to release the hold.",
      computePlanDigest(plan),
    ].join("\n");
  }

  #audit(): string {
    const lines: string[] = [];
    const { events, states } = this.#log.read();
    for (const event of events) {
      if (event.step.startsWith("approval-") && event.state === "sending" && states.get(event.step) === "committed") continue;
      lines.push([event.step, event.state, event.detail, event.evidence?.ref].filter(Boolean).join(" · "));
    }
    if (this.#needsAudit) {
      lines.push("Approval recording interrupted. Check the last entry. Fresh approval required.");
      this.#needsAudit = false;
    }
    return lines.join("\n") || "No events.";
  }

  #record(step: string, detail: string): string {
    const id = step + "-" + ++this.#decision;
    this.#log.append({ step: id, state: "failed", evidence: null, detail });
    return detail;
  }

  #blocker(): string | undefined {
    if (!this.#approval) return this.#record("review", "Approval required. Use approve.");
    const check = verifyPlanApproval(this.#plan(), this.#approval, new Date(this.#now()).toISOString());
    if (check.valid && this.#edited) {
      return this.#record("review", "Blocked stale approval after edit. Approve the preview again.");
    }
    if (!check.valid) {
      const issues = check.issues.map(i => `${i.stepId ?? "plan"}: ${i.reason}`).join(", ");
      return this.#record("review", `Blocked stale approval · ${issues}. Review again.`);
    }
  }

  command(input: string): string {
    const line = input.trim();
    if (line === "audit") return this.#audit();
    if (this.#needsAudit) return "Approval recording interrupted. Run audit before continuing.";
    if (line === "preview") return this.#preview();
    if (line === "undo") return this.#undo();
    if (line === "retry") return this.#retry();
    if (this.#phase === "ambiguous") return "Hold outcome ambiguous. Use retry to check H42. Do not resend.";
    if (this.#phase !== "review") return `Order is ${this.#phase}. Inspect audit. Start a new session for another order.`;
    if (line.startsWith("edit")) {
      const match = /^edit ([1-9]|[1-4][0-9]|50) (north|west)$/.exec(line);
      if (!match) return editUsage;
      const change = `${this.#qty} at ${this.#supplier} → ${match[1]} at ${match[2]}`;
      if (this.#qty !== Number(match[1]) || this.#supplier !== match[2]) this.#edited = true;
      this.#qty = Number(match[1]);
      this.#supplier = match[2] === "north" ? "north" : "west";
      return change + "\n" + (this.#approval && this.#edited ? "Prior approval void. Review again.\n" : "") + this.#preview();
    }
    if (line === "approve") {
      const now = this.#now();
      const plan = this.#plan();
      this.#approval = undefined;
      const candidate = approvePlan(plan, {
        approvedBy: "local-buyer", approvedAt: new Date(now).toISOString(),
        expiresAt: new Date(now + 600_000).toISOString(),
        grantedPermissions: plan.steps.flatMap(s => s.contract.requiredPermissions),
      });
      const step = "approval-" + ++this.#decision;
      const detail = `local-buyer approved ${this.#qty} × ${sku} for ${this.#supplier} at ${new Date(now).toISOString()} · 10 min · ${candidate.digest}`;
      // A directory sync error may leave a visible record. Never activate it on an exception.
      this.#needsAudit = true;
      this.#log.append({ step, state: "sending", evidence: null, detail: "Recording local approval" });
      this.#log.append({ step, state: "committed", evidence: { kind: "receipt", ref: candidate.digest }, detail });
      this.#needsAudit = false;
      this.#approval = candidate;
      this.#edited = false;
      return detail;
    }
    if (!/^run( (before|lost|unknown|refused|stale))?$/.test(line)) return runUsage;
    return this.#blocker() ?? this.#run(line.split(" ")[1]);
  }

  #run(mode?: string): string {
    if (mode === "stale") this.#inventory.adjust(sku, -1, 1); // Simulate another buyer.
    const check = "stock-" + ++this.#stockReads;
    this.#log.append({ step: check, state: "sending", evidence: null, detail: warehouse + "/" + sku });
    const { stock, version } = this.#inventory.getStock(sku);
    this.#log.append({ step: check, state: "committed", evidence: { kind: "receipt", ref: "v" + version },
      detail: `${stock} available` });
    if (version !== 1 || stock < this.#qty) {
      this.#phase = "closed";
      return this.#record("hold", "Stock version changed. No hold. Refresh in a new session.");
    }
    if (mode === "before") {
      this.#phase = "unsent";
      return this.#record("transport", "Timeout before submission. Nothing sent. Use retry.");
    }
    return this.#send(mode);
  }

  #send(mode?: string): string {
    const detail = `${holdKey} · ${this.#qty} × ${sku} at ${warehouse}`;
    this.#log.append({ step: "hold", state: "sending", evidence: null, detail });
    // An interrupted append can leave the provider ahead of the published log.
    this.#phase = "ambiguous";
    this.#draftRefused = mode === "refused";
    const hold = this.#reservations.hold(sku, this.#qty, holdKey, 1);
    if (mode === "lost" || mode === "unknown") {
      this.#lookupUnavailable = mode === "unknown";
      this.#log.append({ step: "hold", state: "ambiguous", evidence: null, detail: "Timeout after send" });
      return "Hold outcome unknown. Draft paused. Use retry to check H42 before any write.";
    }
    this.#log.append({ step: "hold", state: "committed", evidence: { kind: "receipt", ref: hold.id } });
    return this.#prepare(hold, this.#draftRefused);
  }

  #retry(): string {
    if (this.#phase === "unsent") {
      this.#phase = "review";
      return this.#blocker() ?? this.#run();
    }
    if (this.#phase !== "ambiguous") return "No safe retry pending. Inspect audit.";
    const { states, events } = this.#log.read();
    if (states.get("hold") === "sending") {
      this.#log.append({ step: "hold", state: "ambiguous", evidence: null, detail: "Interrupted confirmation" });
    }
    const hold = this.#lookupUnavailable ? undefined : this.#reservations.findByKey(holdKey);
    if (!hold) {
      this.#phase = "waiting";
      const detail = "No H42 evidence. Ask an operator to inspect reservations. Do not resend or release.";
      this.#log.append({ step: "hold", state: "waiting", evidence: null, detail });
      return detail;
    }
    if (states.get("hold") === "committed") {
      // A sync failure can leave the confirmation visible. Reuse it only after a matching lookup.
      const confirmation = events.find(e => e.step === "hold" && e.state === "committed");
      if (confirmation?.evidence?.ref !== hold.id) throw new Error("Conflicting H42 evidence. Ask an operator.");
    } else {
      this.#log.append({ step: "hold", state: "committed", detail: "Found H42 after timeout",
        evidence: { kind: "reconcile", result: "applied", ref: hold.id } });
    }
    return "Found H42. No second hold. " + this.#prepare(hold, this.#draftRefused);
  }

  #prepare(hold: Hold, refused: boolean): string {
    this.#phase = "partial";
    const stop = this.#blocker();
    if (stop) return stop + " Hold active. Use undo.";
    if (hold.id !== "hold-1" || hold.released || hold.qty !== this.#qty || hold.sku !== sku) {
      return this.#record("draft", "Hold precondition failed. Inspect audit.");
    }
    const detail = `${draftId} for ${this.#supplier} · ${hold.qty} × ${sku} against ${hold.id}`;
    this.#log.append({ step: "draft", state: "sending", evidence: null, detail });
    if (refused) {
      this.#log.append({ step: "draft", state: "failed", evidence: { kind: "receipt", ref: "refused-D42" } });
      return "Draft refused. Hold active. Use undo to release it.";
    }
    this.#draft = { id: draftId, supplier: this.#supplier, qty: hold.qty, holdId: hold.id, status: "draft" };
    this.#log.append({ step: "draft", state: "committed", evidence: { kind: "receipt", ref: draftId } });
    this.#phase = "complete";
    return `Prepared ${detail}. No email sent. Use undo to void and release.`;
  }

  #undo(): string {
    if (this.#phase !== "complete" && this.#phase !== "partial") return "Nothing confirmed to undo.";
    const hold = this.#reservations.findByKey(holdKey);
    if (!hold || hold.released) return "Stop. Ask an operator to verify H42.";
    if (this.#draft) {
      this.#draft.status = "void";
      this.#log.append({ step: "draft", state: "compensated", detail: "Buyer requested undo", evidence: { kind: "receipt", ref: "void-D42" } });
    }
    this.#reservations.release(hold.id);
    this.#log.append({ step: "hold", state: "compensated", detail: "Buyer requested undo", evidence: { kind: "receipt", ref: "released-" + hold.id } });
    this.#phase = "closed";
    return (this.#draft ? "Voided D42. " : "") + "Released H42. Stock restored to 50.";
  }
}
