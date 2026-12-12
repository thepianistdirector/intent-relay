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
  const submitted = audit.findIndex(line => line.includes("D42 submitting"));
  if (submitted < 0 || (interrupted === "H42" && submitted <= reconciled)) failures.push("draft before hold");
  for (const key of ["H42", "D42"]) {
    if (audit.filter(line => line.includes(key + " submitting")).length !== 1) failures.push("submission count");
  }
  return failures;
}
