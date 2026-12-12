import { remedyText } from "./remedy.js";
import { validateTerms, type Review } from "./order.js";
import { prepare, type Selection } from "./packet.js";

type Evidence = ReturnType<typeof prepare>["data"];

// Multinomial naive Bayes over an intentionally small English corpus.
// This model selects the explanation. It cannot decide whether to perform a write.
const corpus = {
  repeat: [
    "retry hold again send again repeat duplicate submit another order",
    "please resend the lost request retry the supplier write again",
  ],
  price: [
    "what would the new quote cost price expense per unit",
    "compare total amount budget limit change ceiling expensive price",
  ],
  evidence: [
    "what is confirmed receipt history known unknown evidence",
    "which commitments are pending status audit show hold receipt",
  ],
  recovery: [
    "how can we recover restore resolve safely restart",
    "what should happen next lookup reconcile pause help handoff",
  ],
};

function words(text: string) {
  return text.toLowerCase().match(/[a-z]+/g)?.filter(w => !["the", "what", "is", "a", "it"].includes(w)) ?? [];
}

const vocabulary = new Set<string>();
const classes = Object.entries(corpus).map(([topic, examples]) => {
  const counts = new Map<string, number>();
  const tokens = examples.flatMap(words);
  for (const word of tokens) {
    vocabulary.add(word);
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return { topic, counts, size: tokens.length };
});

function classify(question: string) {
  if (typeof question !== "string" || question.length > 500) throw new Error("Expected a short question");
  const tokens = words(question).filter(w => vocabulary.has(w));
  if (!tokens.length) return "unknown";
  const scores = classes.map(({ topic, counts, size }) => ({
    topic, score: tokens.reduce((n, word) => n + Math.log(((counts.get(word) ?? 0) + 1) /
      (size + vocabulary.size)), 0),
  })).sort((a, b) => b.score - a.score);
  return scores[0]!.score === scores[1]!.score ? "unknown" : scores[0]!.topic;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected an object");
  return value as Record<string, unknown>;
}

function keys(row: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(row).some(key => !allowed.includes(key))) throw new Error("Unexpected field");
}

function evidence(input: unknown): Evidence {
  const row = record(input);
  keys(row, ["version", "authority", "selection", "confirmed", "uncertain", "decision", "terms", "remedy"]);
  const fail = () => { throw new Error("Invalid v1 handoff evidence"); };
  if (row.version !== 1 || row.authority !== "read-only" || !Array.isArray(row.confirmed) ||
      !['[]', '["H42"]', '["H42","D42"]'].includes(JSON.stringify(row.confirmed))) fail();
  const packet = input as Evidence;
  const { decision, confirmed, uncertain, selection, terms } = packet;
  if (packet.remedy != null) {
    if (!["outside", "cut", "requested", "released"].includes(packet.remedy) || decision !== "operator" ||
        confirmed.join() !== "H42" || uncertain !== null) fail();
  } else if (decision === "operator") fail();
  if (!["operator", "lookup", "price", "approve", "ready", "complete"].includes(decision) ||
      (decision === "complete") !== (confirmed.length === 2) ||
      (decision === "lookup") !== (uncertain !== null) ||
      (uncertain !== null && uncertain !== (confirmed.length ? "D42" : "H42"))) fail();
  if (selection === "terms" && terms) {
    keys(record(terms), ["snapshot", "supplier", "units", "unitPriceCents", "limitCents"]);
    validateTerms({ supplier: terms.supplier, units: terms.units, limit: terms.limitCents });
    validateTerms({ supplier: terms.supplier, units: terms.units, limit: terms.unitPriceCents });
    if (!packet.remedy && !uncertain && (decision === "price") !== (terms.unitPriceCents > terms.limitCents)) fail();
  } else if (selection !== "status" || terms !== null) fail();
  return packet;
}

const money = (n: number) => "$" + (n / 100).toFixed(2);

export function advise(input: unknown, question: string) {
  const { confirmed, uncertain, decision, terms, remedy } = evidence(input);
  const topic = classify(question);
  const detail = {
    operator: remedy ? remedyText(remedy) : "",
    lookup: `${uncertain} is uncertain. Do not resend or release. Ask the operator to check that receipt first.`,
    price: "Pause for the buyer. The current price exceeds the approved limit.",
    approve: "Request a fresh buyer review. This copy cannot authorize the next step.",
    ready: "The local buyer must check the current approval. No authority transfers.",
    complete: "The draft is confirmed. Do not send another request.",
  };
  const lines = [detail[decision]];
  if (topic === "repeat") lines.push("A second submission could duplicate a commitment.");
  if (topic === "unknown") lines.push("Try asking about receipts, recovery or price.");
  if (topic === "price" && !terms) lines.push("Price details were withheld.");
  if (terms && (topic === "price" || terms.unitPriceCents > terms.limitCents)) {
    const over = (terms.unitPriceCents - terms.limitCents) * terms.units;
    lines.push(`Quote ${money(terms.unitPriceCents)} each. Total ${money(terms.units * terms.unitPriceCents)}.`);
    if (over > 0) lines.push(`${money(over)} over the buyer's total ceiling. Do not raise it automatically.`);
  }
  lines.push("Confirmed on the supplied record: " + (confirmed.join(", ") || "nothing") + ".");
  return { topic, action: decision, text: lines.join("\n") };
}

/** Offline suggestion only. Re-import requires a live comparison and buyer decision. */
export function suggestLimit(input: unknown, template: unknown) {
  const packet = evidence(input);
  const proposal = record(template);
  keys(proposal, ["version", "basedOn", "limit"]);
  if (packet.decision !== "price" || !packet.terms || proposal.limit !== packet.terms.limitCents ||
      proposal.version !== 1 || proposal.basedOn !== packet.terms.snapshot ||
      typeof proposal.basedOn !== "string" || !/^sha256:[a-f0-9]{64}$/.test(proposal.basedOn)) {
    throw new Error("Resolve uncertainty and supply the matching terms template first");
  }
  return { version: 1, basedOn: proposal.basedOn, limit: packet.terms.unitPriceCents };
}

export const operations = [
  "intent.preview", "commitments.inspect", "recovery.plan", "handoff.prepare", "assistant.ask",
] as const;

/** The trusted host chooses the disclosure ceiling. No operation here can advance an order. */
export function operate(r: Review, name: string, args: unknown = {}, ceiling: Selection = "status") {
  const params = record(args);
  keys(params, name === "handoff.prepare" ? ["selection"] : name === "assistant.ask" ? ["question"] : []);
  const packet = prepare(r, ceiling);
  switch (name) {
    case "intent.preview":
      if (ceiling !== "terms") throw new Error("Terms permission required");
      return { summary: r.summary, decision: r.decision };
    case "commitments.inspect":
      return { remedy: packet.data.remedy, confirmed: packet.data.confirmed, uncertain: packet.data.uncertain };
    case "recovery.plan":
      return advise(packet.data, "next recovery");
    case "handoff.prepare":
      if (params.selection === undefined || params.selection === "status") return prepare(r);
      if (params.selection === "terms" && ceiling === "terms") return packet;
      throw new Error("Selection unavailable");
    case "assistant.ask":
      if (typeof params.question !== "string") throw new Error("Expected question");
      return advise(packet.data, params.question);
    default: throw new Error("Unknown read operation");
  }
}
