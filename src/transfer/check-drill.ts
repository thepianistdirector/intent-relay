import type { Review } from "./order.js";
import type { Key, Receipt } from "./providers.js";

/** Compare both independent provider histories against the reviewed terms. */
export function checkDrill(
  review: Review,
  evidence: { holds: Receipt[]; drafts: Receipt[] },
  audit: string[],
  interrupted: Key,
): string[] {
  const failures: string[] = [];
  if (review.decision !== "complete" || review.pending || review.confirmed.join(",") !== "H42,D42") {
    failures.push("incomplete journal");
  }
  if (evidence.holds.length !== 1) failures.push("hold count");
  if (evidence.drafts.length !== 1) failures.push("draft count");
  const [hold] = evidence.holds;
  const [draft] = evidence.drafts;
  if (hold?.key !== "H42" || draft?.key !== "D42" || draft.hold !== hold.key) failures.push("unlinked draft");
  if (draft?.price !== review.price || review.price > review.limit) failures.push("price");
  for (const effect of [...evidence.holds, ...evidence.drafts]) {
    if (effect.order !== review.id || effect.supplier !== review.supplier ||
        effect.units !== review.units || effect.sku !== "SKU-42") failures.push("wrong order");
  }
  const reconciled = audit.findIndex(line => line.includes(interrupted + " confirmed by lookup"));
  if (reconciled < 0) failures.push("missing reconciliation");
  let previous = -1;
  for (const key of ["H42", "D42"]) {
    const sent = audit.findIndex(line => line.includes(key + " submitting"));
    if (audit.filter(line => line.includes(key + " confirmed by ")).length !== 1) failures.push("confirmation count");
    const source = key === interrupted ? "lookup" : "receipt";
    const confirmed = audit.findIndex(line => line.includes(key + " confirmed by " + source + " ·"));
    if (confirmed < 0) failures.push("confirmation source");
    if (!audit[sent]?.endsWith(`${key} submitting · ${review.digest}`)) failures.push("submission digest");
    const row = key === "H42" ? hold : draft;
    if (!row || !audit[confirmed]?.endsWith(`${key} confirmed by ${source} · ${row.supplier} · ${row.units} units`)) {
      failures.push("confirmation details");
    }
    if (sent <= previous || confirmed <= sent || (key === interrupted && confirmed !== reconciled)) {
      failures.push("event order");
    }
    previous = confirmed;
  }
  for (const key of ["H42", "D42"]) {
    if (audit.filter(line => line.includes(key + " submitting")).length !== 1) failures.push("submission count");
  }
  return failures;
}
