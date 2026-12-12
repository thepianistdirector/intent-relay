import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

const path = ".github/review-models.json";
const policy = JSON.parse(readFileSync(path, "utf8"));
const current = "gpt-6.3-astra";
const openai = { family: "openai" };

function check(models: Record<string, unknown>) {
  const root = mkdtempSync(join(tmpdir(), "relay-policy-"));
  try {
    for (const file of ["README.md", "ROADMAP.md", "AGENTS.md", "CONTRIBUTING.md", "PROGRESS.md", "BLOCKERS.md", "LICENSE"]) {
      copyFileSync(file, join(root, file));
    }
    mkdirSync(join(root, ".github"));
    writeFileSync(join(root, path), JSON.stringify({ version: 1, models }));
    const history = JSON.stringify({ primaryModel: { provider: "openai", model: "gpt-6.2-astra", effort: "high" } });
    const archive = join(root, "task-contracts.json");
    writeFileSync(archive, history);
    const result = spawnSync(process.execPath, ["scripts/check-repo-hygiene.mjs", root], { encoding: "utf8" });
    expect(readFileSync(archive, "utf8")).toBe(history);
    return result;
  } finally {
    rmSync(root, { recursive: true });
  }
}

it("accepts the current family map without rewriting earlier attribution", () => {
  expect(policy.version).toBe(1);
  expect(policy.models[current]).toEqual(openai);
  expect(policy.models["claude-opus-5-5"].family).toBe("anthropic");
  for (const id of ["gemini-4-neon", "gemini-4-neon-high", "gemini-4-neon-medium"]) {
    expect(policy.models[id].family).toBe("google");
  }
  expect(check(policy.models).status).toBe(0);
});

it.each(["gpt-6.2-astra", "gpt-6", "gpt-6-astra", "GPT-6.3-Astra", "gpt-6.3-astra-low"])(
  "rejects an additional OpenAI identity %s", id => {
    const result = check({ ...policy.models, [id]: openai });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(id);
  },
);

it("rejects a legacy-only map or a mislabeled current family", () => {
  const legacy = { ...policy.models, "gpt-6.2-astra": openai };
  delete legacy[current];
  expect(check(legacy).status).toBe(1);
  expect(check({ ...policy.models, [current]: { family: "google" } }).status).toBe(1);
});

it("rejects an unsupported low-effort override in the family map", () => {
  expect(check({ ...policy.models, [current]: { ...openai, minEffort: "low" } }).status).toBe(1);
});

it.each([["astra-6.3", "anthropic"], ["other", "google"], ["claude-opus-5-5", "google"],
  ["gemini-4-neon", "anthropic"]])("rejects unregistered family pairing %s / %s", (id, family) => {
  const result = check({ ...policy.models, [id]: { family } });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(id);
});
