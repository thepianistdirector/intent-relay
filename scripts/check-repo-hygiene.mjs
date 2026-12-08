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

const readIfPresent = (rel) => {
  const full = resolve(root, rel);
  return existsSync(full) ? readFileSync(full, "utf8") : "";
};

const license = readIfPresent("LICENSE");
if (license) {
  if (!license.includes("GNU AFFERO GENERAL PUBLIC LICENSE") || !license.includes("Version 3")) {
    errors.push("LICENSE does not contain GNU AGPL-3.0 header");
  }
  if (/^\s*\r?\n/.test(license)) {
    errors.push("LICENSE starts with a blank line");
  }
}

const readme = readIfPresent("README.md");
if (readme) {
  for (const needle of [
    "https://tanduna.com/projects/intent-relay",
    "ROADMAP.md",
    "CONTRIBUTING.md",
    "AGPL-3.0",
  ]) {
    if (!readme.includes(needle)) {
      errors.push(`README.md missing expected reference: ${needle}`);
    }
  }
}

const roadmap = readIfPresent("ROADMAP.md");
if (roadmap) {
  for (const needle of ["North Star", "W1", "W2", "W3", "W4", "W5", "W6", "v0.1"]) {
    if (!roadmap.includes(needle)) {
      errors.push(`ROADMAP.md missing expected section/milestone: ${needle}`);
    }
  }
}

const agents = readIfPresent("AGENTS.md");
if (agents) {
  for (const id of [
    "2026-12-08-intent-relay-intent-relay-north-star-e6b079",
    "2026-12-08-intent-relay-intent-relay-audience-18e464",
    "2026-12-08-intent-relay-intent-relay-first-release-b92d7e",
    "2026-12-08-intent-relay-intent-relay-out-of-scope-d14daa",
  ]) {
    if (!agents.includes(id)) {
      errors.push(`AGENTS.md missing recorded owner rule id: ${id}`);
    }
  }
}

for (const jsonRel of ["project-plan.json", "task-contracts.json", ".github/review-models.json"]) {
  const full = resolve(root, jsonRel);
  if (!existsSync(full)) continue;
  try {
    const parsed = JSON.parse(readFileSync(full, "utf8"));
    if (jsonRel === ".github/review-models.json") {
      const models = parsed.models ?? {};
      for (const requiredModel of ["claude-opus-5-5", "gpt-6.2-astra", "gemini-4-neon"]) {
        if (!models[requiredModel]) {
          errors.push(`.github/review-models.json missing model: ${requiredModel}`);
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
