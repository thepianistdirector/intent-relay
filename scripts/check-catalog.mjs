import { loadExampleContracts, loadScenarios } from "../dist/catalog/src/scenarios/index.js";

function report(file, error) {
  if (error) process.exitCode = 1;
  console.log(file, error ?? "PASS");
}

let contracts;
try {
  contracts = await loadExampleContracts(report);
} catch (error) {
  if (!process.exitCode) report("src/examples", String(error));
}

let failed = false;
try {
  if (contracts) loadScenarios("scenarios", (file, error) => {
    if (error) failed = true;
    report(file, error);
  }, contracts);
} catch (error) {
  if (!failed) report("scenarios", String(error));
}
