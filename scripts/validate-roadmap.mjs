#!/usr/bin/env node
// Validates tanduna/roadmap.json against the shape Tanduna's roadmap upload expects.
// Usage: node scripts/validate-roadmap.mjs [--self-test]
import { readFileSync } from "node:fs";

const HORIZONS = ["5 years", "3 years", "12 months"];
const QUARTERS = [
  ["Q1 · Dec 2026–Feb 2027", "now"],
  ["Q2 · Mar–May 2027", "next"],
  ["Q3 · Jun–Aug 2027", "later"],
  ["Q4 · Sep–Nov 2027", "later"],
];

export function validateRoadmap(d) {
  const errors = [];
  const str = (v, max, where) => {
    if (typeof v !== "string" || v.trim() === "") errors.push(`${where}: must be a non-empty string`);
    else if (v.length > max) errors.push(`${where}: ${v.length} chars, max ${max}`);
  };
  const goals = (g, where) => {
    if (!Array.isArray(g) || g.length === 0 || g.length > 8) {
      errors.push(`${where}.goals: must hold 1 to 8 goals`);
      return;
    }
    g.forEach((x, i) => str(x, 240, `${where}.goals[${i}]`));
  };
  const keys = (o, allowed, where) => {
    for (const k of Object.keys(o ?? {})) if (!allowed.includes(k)) errors.push(`${where}: unexpected key "${k}"`);
  };
  if (d === null || typeof d !== "object" || Array.isArray(d)) return ["root: must be an object"];
  keys(d, ["vision", "horizons", "quarters"], "root");
  str(d.vision, 1200, "vision");
  if (!Array.isArray(d.horizons) || d.horizons.length !== HORIZONS.length) {
    errors.push(`horizons: must list exactly ${HORIZONS.join(", ")}`);
  } else {
    d.horizons.forEach((h, i) => {
      const where = `horizons[${i}]`;
      keys(h, ["label", "summary", "goals"], where);
      if (h?.label !== HORIZONS[i]) errors.push(`${where}.label: expected "${HORIZONS[i]}"`);
      str(h?.summary, 800, `${where}.summary`);
      goals(h?.goals, where);
    });
  }
  if (!Array.isArray(d.quarters) || d.quarters.length !== QUARTERS.length) {
    errors.push(`quarters: must list exactly ${QUARTERS.length} quarters`);
  } else {
    d.quarters.forEach((q, i) => {
      const where = `quarters[${i}]`;
      keys(q, ["label", "status", "theme", "summary", "goals"], where);
      if (q?.label !== QUARTERS[i][0]) errors.push(`${where}.label: expected "${QUARTERS[i][0]}"`);
      if (q?.status !== QUARTERS[i][1]) errors.push(`${where}.status: expected "${QUARTERS[i][1]}"`);
      str(q?.theme, 120, `${where}.theme`);
      str(q?.summary, 800, `${where}.summary`);
      goals(q?.goals, where);
    });
  }
  return errors;
}

// Checks tanduna/quarter-plan.json: six waves of 8-12 quests (50-70 in total), every quest known to
// tanduna/quests.json exactly once, and every dependency placed in the same or an earlier wave.
export function validateQuarterPlan(plan, quests) {
  const errors = [];
  const byId = new Map(quests.map((q) => [q.id, q]));
  if (!Array.isArray(plan?.waves) || plan.waves.length !== 6) return ["quarter-plan: must have exactly 6 waves"];
  const waveOf = new Map();
  let total = 0;
  plan.waves.forEach((w, i) => {
    const where = `quarter-plan.waves[${i}]`;
    if (typeof w?.name !== "string" || !w.name.startsWith(`Wave ${i + 1} · `)) errors.push(`${where}.name: must start with "Wave ${i + 1} · "`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(w?.start ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(w?.end ?? "")) errors.push(`${where}: start and end must be YYYY-MM-DD`);
    const qs = Array.isArray(w?.quests) ? w.quests : [];
    if (qs.length < 8 || qs.length > 12) errors.push(`${where}: has ${qs.length} quests, needs 8 to 12`);
    total += qs.length;
    for (const q of qs) {
      if (!byId.has(q?.id)) errors.push(`${where}: unknown quest ${JSON.stringify(q?.id)}`);
      if (typeof q?.taskId !== "string" || !q.taskId.startsWith("tsk_")) errors.push(`${where}: ${q?.id} needs a Tanduna taskId`);
      if (waveOf.has(q?.id)) errors.push(`${where}: ${q?.id} appears twice`);
      waveOf.set(q?.id, i);
    }
  });
  if (total < 50 || total > 70) errors.push(`quarter-plan: ${total} quests, needs 50 to 70`);
  for (const [id, i] of waveOf) {
    for (const dep of byId.get(id)?.dependsOn ?? []) {
      if (!waveOf.has(dep)) errors.push(`quarter-plan: ${id} depends on ${dep}, which is not in the plan`);
      else if (waveOf.get(dep) > i) errors.push(`quarter-plan: ${id} (wave ${i + 1}) depends on ${dep} (wave ${waveOf.get(dep) + 1})`);
    }
  }
  return errors;
}

const readJson = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));

function selfTest() {
  const good = JSON.parse(readFileSync(new URL("../tanduna/roadmap.json", import.meta.url), "utf8"));
  const cases = [
    ["long vision", (d) => (d.vision = "x".repeat(1201)), "vision: 1201 chars"],
    ["nine goals", (d) => (d.horizons[0].goals = Array(9).fill("g")), "must hold 1 to 8 goals"],
    ["wrong status", (d) => (d.quarters[0].status = "later"), 'expected "now"'],
    ["extra key", (d) => (d.extra = 1), 'unexpected key "extra"'],
    ["long goal", (d) => (d.quarters[1].goals[0] = "y".repeat(241)), "241 chars, max 240"],
  ];
  let failed = 0;
  for (const [name, mutate, expect] of cases) {
    const d = structuredClone(good);
    mutate(d);
    const errs = validateRoadmap(d);
    if (!errs.some((e) => e.includes(expect))) {
      failed++;
      console.error(`self-test "${name}" did not report "${expect}": ${JSON.stringify(errs)}`);
    }
  }
  const plan = readJson("../tanduna/quarter-plan.json");
  const quests = readJson("../tanduna/quests.json").quests;
  const planCases = [
    ["five waves", (p) => p.waves.pop(), "exactly 6 waves"],
    ["duplicate quest", (p) => p.waves[1].quests.push(structuredClone(p.waves[0].quests[0])), "appears twice"],
    ["unknown quest", (p) => (p.waves[2].quests[0].id = "IR-Q99"), "unknown quest"],
    ["dependency later", (p) => p.waves[0].quests.push(p.waves[5].quests.shift()), "depends on"],
    ["small wave", (p) => p.waves[3].quests.splice(0, 2), "needs 8 to 12"],
  ];
  for (const [name, mutate, expect] of planCases) {
    const p = structuredClone(plan);
    mutate(p);
    const errs = validateQuarterPlan(p, quests);
    if (!errs.some((e) => e.includes(expect))) {
      failed++;
      console.error(`self-test "${name}" did not report "${expect}": ${JSON.stringify(errs)}`);
    }
  }
  if (failed) process.exit(1);
  console.log(`roadmap validator self-test: ${cases.length + planCases.length} cases passed`);
}

if (process.argv.includes("--self-test")) {
  selfTest();
} else {
  const d = JSON.parse(readFileSync(new URL("../tanduna/roadmap.json", import.meta.url), "utf8"));
  const errs = [
    ...validateRoadmap(d),
    ...validateQuarterPlan(readJson("../tanduna/quarter-plan.json"), readJson("../tanduna/quests.json").quests),
  ];
  if (errs.length) {
    for (const e of errs) console.error(e);
    process.exit(1);
  }
  console.log("tanduna/roadmap.json and tanduna/quarter-plan.json are valid");
}
