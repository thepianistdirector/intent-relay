#!/usr/bin/env node
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root = process.argv[2] ? resolve(process.argv[2]) : process.cwd();
const errors = [];

const requiredFiles = [
  "README.md",
  "ROADMAP.md",
  "AGENTS.md",
  "CONTRIBUTING.md",
  "PROGRESS.md",
  "BLOCKERS.md",
  "LICENSE",
  ".github/review-models.json",
];

for (const rel of requiredFiles) {
  const full = resolve(root, rel);
  if (!existsSync(full)) {
    errors.push(`Missing required file: ${rel}`);
    continue;
  }
  const content = readFileSync(full, "utf8");
  if (content.trim().length === 0) {
    errors.push(`Required file is empty: ${rel}`);
  }
}

const licensePath = resolve(root, "LICENSE");
if (existsSync(licensePath)) {
  const license = readFileSync(licensePath, "utf8");
  if (!license.includes("GNU AFFERO GENERAL PUBLIC LICENSE") || !license.includes("Version 3")) {
    errors.push("LICENSE does not contain GNU AGPL-3.0 header");
  }
  if (/^\s*\r?\n/.test(license)) {
    errors.push("LICENSE starts with a blank line");
  }
}

for (const jsonRel of ["project-plan.json", "task-contracts.json", ".github/review-models.json"]) {
  const full = resolve(root, jsonRel);
  if (!existsSync(full)) continue;
  try {
    const parsed = JSON.parse(readFileSync(full, "utf8"));
    if (jsonRel === ".github/review-models.json") {
      const models = parsed.models ?? {};
      const families = new Map([
        ["claude-opus-5-5", "anthropic"],
        ["gpt-6.3-astra", "openai"],
        ["gemini-4-neon", "google"],
        ["gemini-4-neon-high", "google"],
        ["gemini-4-neon-medium", "google"],
      ]);
      if (parsed.version !== 1) errors.push("Unsupported review model map version");
      for (const id of families.keys()) {
        if (!Object.hasOwn(models, id)) errors.push(`.github/review-models.json missing model: ${id}`);
      }
      for (const [id, entry] of Object.entries(models)) {
        if (!families.has(id) || entry?.family !== families.get(id) || Object.keys(entry).length !== 1) {
          errors.push(`Invalid review model or family: ${id}`);
        }
      }
    }
  } catch (err) {
    errors.push(`Invalid JSON in ${jsonRel}: ${err.message}`);
  }
}

if (errors.length > 0) {
  console.error("Repository hygiene check FAILED:");
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log("Repository hygiene check PASSED.");
