#!/usr/bin/env node
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const VALID_DIFFICULTIES = new Set(["S", "M", "L"]);
const VALID_MILESTONES = new Set(["W1", "W2", "W3", "W4", "W5", "W6"]);
const VALID_QUARTERS = new Set(["Q1", "Q2", "Q3", "Q4"]);

function validateQuestsData(data) {
  const errors = [];
  if (!data || typeof data !== "object") {
    return ["Root JSON value must be an object"];
  }
  if (data.project !== "intent-relay") {
    errors.push(`Expected project "intent-relay", got ${JSON.stringify(data.project)}`);
  }
  if (data.repo !== "https://github.com/thepianistdirector/intent-relay") {
    errors.push(`Unexpected repo URL: ${JSON.stringify(data.repo)}`);
  }
  if (!Array.isArray(data.quests)) {
    return [...errors, "quests must be an array"];
  }
  if (data.quests.length < 6) {
    errors.push(`Expected at least 6 quests, got ${data.quests.length}`);
  }

  const seenIds = new Set();
  const seenIssues = new Set();
  for (const [idx, q] of data.quests.entries()) {
    const prefix = `quests[${idx}] (${q?.id ?? "no-id"})`;
    if (!q || typeof q !== "object") {
      errors.push(`${prefix}: quest must be an object`);
      continue;
    }
    if (typeof q.id !== "string" || !/^IR-Q\d{2}$/.test(q.id)) {
      errors.push(`${prefix}: id must match IR-QNN`);
    } else if (seenIds.has(q.id)) {
      errors.push(`${prefix}: duplicate quest id ${q.id}`);
    } else {
      seenIds.add(q.id);
    }

    for (const strField of ["title", "objective", "testCommand", "expectedDeliverable", "firstStep", "exclusions"]) {
      if (typeof q[strField] !== "string" || q[strField].trim().length < 5) {
        errors.push(`${prefix}: ${strField} must be a non-empty string`);
      }
    }

    if (!VALID_QUARTERS.has(q.quarter)) {
      errors.push(`${prefix}: invalid quarter ${JSON.stringify(q.quarter)}`);
    }
    if (!VALID_MILESTONES.has(q.milestone)) {
      errors.push(`${prefix}: invalid milestone ${JSON.stringify(q.milestone)}`);
    }
    if (!VALID_DIFFICULTIES.has(q.difficulty)) {
      errors.push(`${prefix}: difficulty must be S, M, or L`);
    }

    for (const arrField of ["acceptanceCriteria", "scopePaths", "labels"]) {
      if (!Array.isArray(q[arrField]) || q[arrField].length === 0) {
        errors.push(`${prefix}: ${arrField} must be a non-empty array`);
      } else if (q[arrField].some((item) => typeof item !== "string" || item.trim().length === 0)) {
        errors.push(`${prefix}: ${arrField} entries must be non-empty strings`);
      }
    }

    if (Array.isArray(q.labels) && !q.labels.includes("quest")) {
      errors.push(`${prefix}: labels must include "quest"`);
    }

    if (!Array.isArray(q.dependsOn)) {
      errors.push(`${prefix}: dependsOn must be an array`);
    } else if (q.dependsOn.some((item) => typeof item !== "string" || item.trim().length === 0)) {
      errors.push(`${prefix}: dependsOn entries must be non-empty strings`);
    }

    if (
      typeof q.githubIssue !== "string" ||
      !/^https:\/\/github\.com\/thepianistdirector\/intent-relay\/issues\/\d+$/.test(q.githubIssue)
    ) {
      errors.push(`${prefix}: githubIssue must be a valid intent-relay issue URL`);
    } else if (seenIssues.has(q.githubIssue)) {
      errors.push(`${prefix}: duplicate githubIssue ${q.githubIssue}`);
    } else {
      seenIssues.add(q.githubIssue);
    }
  }

  if (errors.length) return errors;
  const graph = new Map(data.quests.map((q) => [q.id, q.dependsOn]));
  const visiting = new Set();
  const checked = new Set();
  function visit(id) {
    if (visiting.has(id)) return errors.push(`dependency cycle at ${id}`);
    if (checked.has(id)) return;
    visiting.add(id);
    const deps = graph.get(id);
    if (new Set(deps).size !== deps.length) errors.push(`${id}: duplicate dependency`);
    for (const dep of deps) {
      if (!graph.has(dep)) errors.push(`${id}: unknown dependency ${dep}`);
      else visit(dep);
    }
    visiting.delete(id);
    checked.add(id);
  }
  for (const id of graph.keys()) visit(id);
  return errors;
}

function makeValidCatalog() {
  return {
    project: "intent-relay",
    repo: "https://github.com/thepianistdirector/intent-relay",
    quests: Array.from({ length: 6 }, (_, i) => ({
      id: `IR-Q0${i + 1}`,
      title: `Valid quest title ${i + 1}`,
      quarter: "Q1",
      milestone: "W1",
      difficulty: "S",
      labels: ["quest"],
      firstStep: "Write a failing test.",
      exclusions: "No network.",
      objective: "Concrete scoped objective for testing validator.",
      acceptanceCriteria: ["Observable criterion passes"],
      scopePaths: ["src/example/"],
      testCommand: "npm test",
      expectedDeliverable: "Focused pull request with tests.",
      dependsOn: [],
      githubIssue: `https://github.com/thepianistdirector/intent-relay/issues/${i + 100}`,
    })),
  };
}

function runSelfTest() {
  const baseline = validateQuestsData(makeValidCatalog());
  if (baseline.length !== 0) {
    console.error(`Self-test baseline failed unexpectedly: ${baseline.join("; ")}`);
    process.exit(1);
  }

  const cases = [
    {
      name: "same-wave cycle",
      mutate: (c) => {
        c.quests[0].dependsOn = ["IR-Q02"];
        c.quests[1].dependsOn = ["IR-Q01"];
      },
      expected: "cycle",
    },
    {
      name: "missing predecessor",
      mutate: (c) => { c.quests[0].dependsOn = ["IR-Q99"]; },
      expected: "unknown dependency",
    },
    {
      name: "duplicate predecessor",
      mutate: (c) => { c.quests[0].dependsOn = ["IR-Q03", "IR-Q03"]; },
      expected: "duplicate dependency",
    },
    {
      name: "malformed dependsOn entry",
      mutate: (c) => {
        c.quests[0].dependsOn = [null];
      },
      expected: "dependsOn entries must be non-empty strings",
    },
    {
      name: "duplicate quest id",
      mutate: (c) => {
        c.quests[1].id = c.quests[0].id;
      },
      expected: "duplicate quest id",
    },
    {
      name: "missing quest label",
      mutate: (c) => {
        c.quests[0].labels = ["good first issue"];
      },
      expected: 'labels must include "quest"',
    },
  ];

  for (const tc of cases) {
    const catalog = makeValidCatalog();
    tc.mutate(catalog);
    const errors = validateQuestsData(catalog);
    if (!errors.some((e) => e.includes(tc.expected))) {
      console.error(
        `Self-test FAILED for "${tc.name}": expected error containing ${JSON.stringify(tc.expected)}, got ${JSON.stringify(errors)}`,
      );
      process.exit(1);
    }
  }
  console.log(`Quest validator self-test PASSED (${cases.length} targeted negative cases verified).`);
}

if (process.argv[2] === "--self-test") {
  runSelfTest();
  process.exit(0);
}

const fileArg = process.argv[2] ?? "tanduna/quests.json";
const targetPath = resolve(process.cwd(), fileArg);

if (!existsSync(targetPath)) {
  console.error(`Quest validation FAILED: file not found at ${fileArg}`);
  process.exit(1);
}

let parsed;
try {
  parsed = JSON.parse(readFileSync(targetPath, "utf8"));
} catch (err) {
  console.error(`Quest validation FAILED: invalid JSON (${err.message})`);
  process.exit(1);
}

const errors = validateQuestsData(parsed);
if (errors.length > 0) {
  console.error("Quest validation FAILED:");
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(`Quest validation PASSED (${parsed.quests.length} quests verified).`);
