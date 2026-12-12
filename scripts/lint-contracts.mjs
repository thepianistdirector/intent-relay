import { readdirSync } from "node:fs";
import { lintContract, validateOperationContract } from "../dist/lint/src/contracts/index.js";

let count = 0;
const seen = new Set();
for (const file of readdirSync("src/examples", { recursive: true }).sort()) {
  if (!file.endsWith(".ts")) continue;
  const url = new URL("../dist/lint/src/examples/" + file.replace(/\.ts$/, ".js"), import.meta.url);
  const examples = await import(url.href);
  for (const contract of Object.values(examples).flat()) {
    if (seen.has(contract)) continue;
    seen.add(contract);
    count++;
    for (const finding of lintContract(contract)) {
      console.error(file, contract.id, finding.severity, finding.rule, finding.message, finding.fix);
      if (finding.severity === "error") process.exitCode = 1;
    }
    for (const message of validateOperationContract(contract).errors) {
      console.error(file, contract.id, "invalid contract", message);
      process.exitCode = 1;
    }
  }
}
if (!count) throw new Error("No example contracts found");
console.log("Contracts checked:", count);
