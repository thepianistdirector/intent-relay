import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { RunLog } from "../engine/run-log.js";
import { Rehearsal } from "./supplier.js";

const path = join(mkdtempSync(join(tmpdir(), "relay-")), "audit.jsonl");
const session = new Rehearsal(new RunLog(path));
const terminal = createInterface({ input: process.stdin, output: process.stdout, prompt: "relay > " });
const help = [
  "Review    preview   edit <1-50> <north|west>   approve   quit",
  "Simulate  run   run before   run lost   run unknown   run refused   run stale",
  "Recover   retry   undo   audit   help",
  "Try approve, run lost, retry, audit and undo on separate lines.",
].join("\n");
console.log(session.command("preview"));
console.log(help);
console.log("Local audit file after the first decision:", path);
if (process.stdin.isTTY) terminal.prompt();
for await (const line of terminal) {
  if (line.trim() === "quit") break;
  console.log(line.trim() === "help" ? help : session.command(line));
  if (process.stdin.isTTY) terminal.prompt();
}
terminal.close();
