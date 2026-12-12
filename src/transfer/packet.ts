import { remedyText } from "./remedy.js";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalizeJson, type JsonValue } from "../contracts/index.js";
import { validateTerms, type Order, type Review } from "./order.js";

export type Selection = "status" | "terms";
type Proposal = { version: 1; basedOn: string; limit: number };
const usd = (n: number) => "$" + (n / 100).toFixed(2);
function hash(data: JsonValue) {
  return "sha256:" + createHash("sha256").update(canonicalizeJson(data)).digest("hex");
}

// Include evidence changes as well as the last manual edit. Never import a
// decision, agent-supplied receipt or provider URL into the trusted order.
function reference(r: Review) {
  return hash({ version: 1, plan: r.digest, generation: r.approvalGeneration,
    confirmed: r.confirmed, pending: r.pending, decision: r.decision });
}

export function prepare(r: Review, selection: Selection = "status") {
  if (selection !== "terms" && selection !== "status") throw new Error("Unknown selection");
  const editable = ["approve", "ready", "price"].includes(r.decision);
  const terms = selection === "terms" ? {
    snapshot: editable ? reference(r) : null,
    supplier: r.supplier, units: r.units, unitPriceCents: r.price, limitCents: r.limit,
  } : null;
  const proposal: Proposal | null = terms?.snapshot
    ? { version: 1, basedOn: terms.snapshot, limit: r.limit } : null;
  const data = {
    version: 1, authority: "read-only", selection,
    remedy: r.remedy, confirmed: [...r.confirmed], uncertain: r.pending, decision: r.decision, terms,
  };
  const advice = {
    operator: r.remedy ? remedyText(r.remedy) : "",
    lookup: "Ask the operator for a provider lookup. Do not retry or cancel.",
    price: "Pause for price review. The buyer alone can change the limit.",
    approve: "Wait for the buyer to review the current terms.",
    ready: "Ask the buyer to inspect the local decision. This copy grants no authority.",
    complete: "Retain the draft receipt. No more work is due.",
  };
  const markdown = [
    "# Supplier handoff · v1", "", "Fictional order. Read-only evidence. No permission to write.",
    "", "Confirmed · " + (data.confirmed.join(", ") || "none"),
    "", r.remedy === "outside" ? "Check R42 with the operator." : r.remedy === "requested" ? "R42 release receipt pending." : r.pending ? r.pending + " outcome unknown." : "No outstanding receipt.",
    "", advice[r.decision],
    ...(terms ? ["", `${terms.supplier} · ${terms.units} units at ${usd(terms.unitPriceCents)} each`,
      "", "Buyer limit · " + usd(terms.limitCents) + " per unit.",
      ...(terms.unitPriceCents > terms.limitCents ? ["", "Quote exceeds the limit. A fresh decision is required."] : [])] : []),
    ...(proposal ? ["", "Return only proposal.json. Edit limit in whole US cents. A new lookup or edit can invalidate this copy."] : []),
  ].join("\n") + "\n";
  return { data, markdown, proposal };
}

/** Create a fresh, owner-only directory. Refuse to replace an existing export. */
export function savePacket(directory: string, packet: ReturnType<typeof prepare>): void {
  mkdirSync(directory, { mode: 0o700 });
  function write(name: string, content: string) {
    writeFileSync(join(directory, name), content, { mode: 0o600, flag: "wx" });
  }
  write("handoff.md", packet.markdown);
  write("handoff.json", JSON.stringify(packet.data, null, 2) + "\n");
  if (packet.proposal) write("proposal.json", JSON.stringify(packet.proposal, null, 2) + "\n");
}

export function compareProposal(r: Review, input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).sort().join(",") !== "basedOn,limit,version") throw new Error("Invalid proposal fields");
  const { version, basedOn, limit } = input as Record<string, unknown>;
  if (version !== 1 || typeof limit !== "number") throw new Error("Expected v1 and a numeric limit");
  if (basedOn !== reference(r)) throw new Error("Stale proposal. Export the current evidence again.");
  if (r.remedy || r.pending || r.decision === "complete") throw new Error("No edit allowed until the receipt is resolved");
  validateTerms({ supplier: r.supplier, units: r.units, limit });
  if (limit === r.limit) throw new Error("No change");
  const text = [
    `${r.supplier} · ${r.units} units · quote ${usd(r.price)} each`,
    `Per-unit limit ${usd(r.limit)} → ${usd(limit)}`,
    `Total ceiling ${usd(r.limit * r.units)} → ${usd(limit * r.units)}`,
    limit < r.price ? "Still below quote. Keep paused." : "A new buyer approval will be required.",
    "Accepting changes only the ceiling. No supplier action.",
  ].join("\n");
  return { text, limit, digest: hash({ version, basedOn, limit }) };
}

export function acceptProposal(order: Order, input: unknown, reviewedDigest: string): void {
  const current = order.inspect();
  const diff = compareProposal(current, input);
  if (reviewedDigest !== diff.digest) throw new Error("Review the exact proposal first");
  order.edit({ limit: diff.limit }, current);
}
