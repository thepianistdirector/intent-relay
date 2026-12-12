import { existsSync, mkdirSync, mkdtempSync, rmdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveReview } from "./offline.js";
import { Order, type Review } from "./order.js";
import { acceptProposal, compareProposal, prepare } from "./packet.js";
import { advise, operate, suggestLimit } from "./assistant.js";

const help = `Intent Relay · fictional supplier lab · US cents
  demo                                    play a scripted handoff in temporary storage
  init DIR                                create a fresh buyer workspace
  review DIR | audit DIR                  inspect terms or journal
  supplier DIR North|West | limit DIR N   change buyer instructions
  approve DIR DIGEST                      approve exactly the displayed request for ten minutes
  step DIR [lost|before|offline]          perform one local step or resolve a pending receipt
  quote DIR N                             simulate a new unit price
  cut DIR                                 simulate evidence of an already accepted workshop cut
  approve-release DIR DIGEST              grant inventory:release for this request for ten minutes
  request-release DIR DIGEST              ask for release without presuming success
  release-receipt DIR                     simulate provider confirmation for the hold only
  ask DIR "question"                      ask the local assistant
  export DIR NEW_FOLDER status|terms      share status alone or include price and terms
  ask-file FOLDER "question"              inspect a copy without the buyer workspace
  suggest FOLDER NEW_FILE                 propose a limit from the supplied quote
  diff DIR FILE                           inspect a returned proposal
  accept DIR FILE DIGEST                  apply that edit without approving a write`;

function read(file: string): unknown {
  if (statSync(file).size > 64 * 1024) throw new Error("Review file too large");
  return JSON.parse(readFileSync(file, "utf8"));
}

function review(r: Review): string {
  return r.summary + "\nReview digest · " + r.digest;
}

function demo(): string {
  const root = mkdtempSync(join(tmpdir(), "relay-demo-"));
  const order = Order.create(root);
  try {
    const start = order.inspect();
    const lines = ["SCRIPTED DEMO · fictional buyer and two independent stores", start.summary];
    order.approve(start.digest);
    order.advance("lost");
    order.quote(1450);
    const status = prepare(order.inspect());
    saveReview(join(root, "status"), status);
    lines.push("Successor · Should I send the hold again?", advise(status.data, "retry hold").text);
    const paused = order.advance();
    const packet = prepare(paused, "terms");
    saveReview(join(root, "terms"), packet);
    lines.push(advise(packet.data, "price").text);
    const proposal = suggestLimit(packet.data, packet.proposal);
    const change = compareProposal(paused, proposal);
    lines.push("Buyer reviews this proposal", change.text);
    acceptProposal(order, proposal, change.digest);
    lines.push(order.inspect().summary);
    order.approve(order.inspect().digest);
    lines.push("Scripted buyer approved corrected terms.", order.advance().summary);
    const { holds, drafts } = order.history();
    lines.push(`Provider records · ${holds.length} hold · ${drafts.length} draft`, "Local demo folder · " + root);
    return lines.join("\n\n");
  } finally { order.close(); }
}

function run(argv: string[]): string {
  const [command, dir, value, extra] = argv;
  if (!command || command === "--help") return help;
  if (command === "demo" && argv.length === 1) return demo();
  if (!dir || argv.length > 4) throw new Error(help);
  if (command === "ask-file" && value && !extra) {
    return advise(read(join(dir, "handoff.json")), value).text;
  }
  if (command === "suggest" && value && !extra) {
    const suggestion = suggestLimit(read(join(dir, "handoff.json")), read(join(dir, "proposal.json")));
    writeFileSync(value, JSON.stringify(suggestion, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    return "Saved one proposed limit. The buyer must review the difference.";
  }
  let order: Order;
  if (command === "init") {
    if (argv.length !== 2) throw new Error(help);
    mkdirSync(dir, { mode: 0o700 });
    try { order = Order.create(dir); }
    catch (error) {
      // Only remove an empty directory created by this command.
      try { rmdirSync(dir); } catch { /* Preserve any surviving files. */ }
      throw error;
    }
  } else {
    if (!["review.db", "inventory.db", "orders.db"].every(f => existsSync(join(dir, f)))) {
      throw new Error("Expected an existing trusted buyer workspace. Use init for a new order.");
    }
    order = new Order(dir);
  }
  try {
    if ((command === "init" || command === "review") && argv.length === 2) return review(order.inspect());
    if (command === "audit" && argv.length === 2) {
      const { holds, drafts, events } = order.auditSnapshot();
      return [...events, `Provider records · ${holds.length} hold · ${drafts.length} draft`].join("\n");
    }
    if (command === "step" && argv.length <= 3 &&
        (value === undefined || value === "before" || value === "offline" || value === "lost")) {
      return review(order.advance(value));
    }
    if (argv.length === 2 && (command === "cut" || command === "release-receipt")) {
      if (command === "cut") order.simulateCut();
      else order.simulateRelease();
      return review(order.inspect());
    }
    if (!value) throw new Error(help);
    if (command === "export" && (extra === "status" || extra === "terms")) {
      saveReview(value, prepare(order.inspect(), extra));
      return "Created a read-only " + extra + " copy. Keep the buyer database private.";
    }
    if (command === "accept" && extra) acceptProposal(order, read(value), extra);
    else if (argv.length !== 3) throw new Error(help);
    else if (command === "ask") {
      const answer = operate(order.inspect(), "assistant.ask", { question: value }, "terms");
      if (answer && "text" in answer) return answer.text;
      throw new Error("No explanation available");
    } else if (command === "diff") {
      const diff = compareProposal(order.inspect(), read(value));
      return diff.text + "\nChange digest · " + diff.digest;
    } else if (command === "approve-release") order.approveRelease(value, ["inventory:release"]);
    else if (command === "request-release") order.requestRelease(value);
    else if (command === "approve") order.approve(value);
    else if (command === "supplier" && (value === "North" || value === "West")) order.edit({ supplier: value });
    else if (command === "limit" && /^\d+$/.test(value)) order.edit({ limit: Number(value) });
    else if (command === "quote" && /^\d+$/.test(value)) order.quote(Number(value));
    else throw new Error(help);
    return review(order.inspect());
  } finally { order.close(); }
}

try {
  console.log(run(process.argv.slice(2)));
} catch (error) {
  console.error(error instanceof Error ? error.message : "Unable to continue");
  process.exitCode = 1;
}
