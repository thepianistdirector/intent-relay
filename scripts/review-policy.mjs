// The caller loads this file and the model map only from the trusted default branch.
import { isDeepStrictEqual } from "node:util";

const supported = new Map([
  ["gpt-6.3-astra", "openai"],
  ["claude-opus-5-5", "anthropic"],
  ["gemini-4-neon", "google"],
  ["gemini-4-neon-high", "google"],
]);
const hash = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value) && !/^0+$/.test(value);
const text = value => typeof value === "string" && value.trim().length > 0;

export function requireValid(ok, reason) {
  if (!ok) throw new Error("Invalid " + reason);
}

function fields(value, names) {
  requireValid(value && typeof value === "object" && !Array.isArray(value) &&
    isDeepStrictEqual(Object.keys(value).sort(), names.split(" ").sort()), "record fields");
}

function family(person, policy) {
  const expected = supported.get(person.model);
  requireValid(policy.version === 1 && expected && policy.models[person.model]?.family === expected &&
    (person.effort === "high" || (person.model === "gpt-6.3-astra" && person.effort === "xhigh")), "model or effort");
  return expected;
}

const binding = "repo pr authorId head base mergeBase target";
const person = "model effort";

export function validate(record, live, policy) {
  const fixed = record?.mode === "BUILDER_FIXED";
  const preflight = record?.mode === "PREFLIGHT";
  requireValid(fixed || preflight || record?.mode === "APPROVE", "route");
  fields(record, binding + " mode author " + (fixed ? "rounds fixes" : "reviewers"));
  for (const key of binding.split(" ")) requireValid(record[key] === live[key], "revision binding");
  requireValid([record.head, record.base, record.mergeBase, live.integration].every(hash), "commit");
  fields(record.author, person);
  requireValid(record.author.model === live.builtBy, "author identity");
  const authorFamily = family(record.author, policy);
  function independent(pair) {
    requireValid(Array.isArray(pair) && pair.length === 2 && pair.every(Boolean), "review pair");
    const families = pair.map(reviewer => family(reviewer, policy));
    requireValid(new Set([authorFamily, ...families]).size === 3, "family independence");
  }
  const proofs = new Set();
  function evidence(digest) {
    requireValid(typeof digest === "string" && /^[0-9a-f]{64}$/.test(digest) &&
      !/^0+$/.test(digest) && !proofs.has(digest), "evidence digest");
    proofs.add(digest);
  }

  if (!fixed) {
    independent(record.reviewers);
    for (const reviewer of record.reviewers) {
      fields(reviewer, preflight ? person : person + " head mergeBase verdict evidence");
      if (preflight) continue;
      requireValid(reviewer.verdict === "APPROVE" && reviewer.head === live.head &&
        reviewer.mergeBase === live.mergeBase, "review verdict or revision");
      evidence(reviewer.evidence);
    }
    return record.mode;
  }

  // Preserve the actual technical verdict and the separate supplementary outcome.
  // Neither is converted to an approval of the corrected revision.
  const findings = new Map();
  requireValid(Array.isArray(record.rounds) && record.rounds.length === 3, "round count");
  for (const [i, round] of record.rounds.entries()) {
    fields(round, "round head mergeBase opus astra");
    requireValid(round.round === i + 1 && hash(round.head) && round.head !== live.head &&
      round.mergeBase === live.mergeBase, "reviewed revision");
    independent([round.opus, round.astra]);
    for (const [report, model, allowed] of [
      [round.opus, "claude-opus-5-5", ["APPROVE", "CHANGES", "NEEDS_EVIDENCE"]],
      [round.astra, "gpt-6.3-astra", ["CLEAR", "FINDINGS", "UNVERIFIED"]],
    ]) {
      fields(report, person + " verdict evidence findings");
      requireValid(report.model === model && allowed.includes(report.verdict), "report identity or outcome");
      evidence(report.evidence);
      requireValid(Array.isArray(report.findings) &&
        (["APPROVE", "CLEAR"].includes(report.verdict) || report.findings.length > 0), "findings");
      for (const id of report.findings) {
        requireValid(text(id) && !findings.has(id), "finding identifier");
        findings.set(id, round.head);
      }
    }
  }
  requireValid(record.rounds[2].opus.findings.length + record.rounds[2].astra.findings.length > 0 &&
    Array.isArray(record.fixes) && record.fixes.length === findings.size, "final correction coverage");
  for (const fix of record.fixes) {
    fields(fix, "finding reviewed head correction command before after");
    requireValid(findings.has(fix.finding) && findings.get(fix.finding) === fix.reviewed &&
      fix.head === live.head && text(fix.correction) && text(fix.command), "correction");
    findings.delete(fix.finding);
    for (const result of [fix.before, fix.after]) {
      fields(result, "exit output evidence");
      requireValid(text(result.output), "test output");
      evidence(result.evidence);
    }
    requireValid(Number.isSafeInteger(fix.before.exit) && fix.before.exit > 0 &&
      fix.after.exit === 0 && fix.before.output !== fix.after.output, "before and after tests");
  }
  return record.mode;
}
