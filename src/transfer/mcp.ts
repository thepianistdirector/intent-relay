import { createInterface } from "node:readline";
import { readReview } from "./order.js";
import { createMcpSession } from "./interfaces.js";

const [, , directory, flag] = process.argv;
if (!directory || (flag !== undefined && flag !== "--terms") || process.argv.length > 4) {
  throw new Error("Expected a trusted order directory and optional --terms");
}
const handle = createMcpSession(() => readReview(directory), flag === "--terms" ? "terms" : "status");
const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of input) {
  try {
    const response = handle(JSON.parse(line));
    if (response) console.log(JSON.stringify(response));
  } catch {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
  }
}
