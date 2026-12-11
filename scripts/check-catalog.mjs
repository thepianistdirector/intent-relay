import { readdirSync } from "node:fs";
import { checkExamples, loadScenarios } from "../dist/catalog/src/scenarios/index.js";

function report(file, error) {
  if (error) process.exitCode = 1;
  console.log(file, error ?? "PASS");
}

const examples = readdirSync("src/examples", { recursive: true }).filter(f => f.endsWith(".ts")).sort();
if (!examples.length) report("src/examples", "No examples found");
for (const file of examples) {
  try {
    const url = new URL("../dist/catalog/src/examples/" + file.replace(/\.ts$/, ".js"), import.meta.url);
    checkExamples(await import(url.href));
    report(file);
  } catch (error) {
    report(file, String(error));
  }
}

let failed = false;
try {
  loadScenarios("scenarios", (file, error) => {
    if (error) failed = true;
    report(file, error);
  });
} catch (error) {
  if (!failed) report("scenarios", String(error));
}
