import { readFileSync } from "node:fs";
import type { PartialFailureScenarioPack } from "./types.js";

export function loadScenarioPack(filePath: string): PartialFailureScenarioPack {
  const raw = readFileSync(filePath, "utf8");
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object") {
    throw new Error(`Scenario pack at ${filePath} must be a JSON object`);
  }
  return parsed as PartialFailureScenarioPack;
}
