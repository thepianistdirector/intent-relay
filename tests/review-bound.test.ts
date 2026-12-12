import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const path = new URL("../scripts/review-bound.mjs", import.meta.url);
const workflow = ".github/workflows/review-bound.yml";
const models = JSON.parse(readFileSync(".github/review-models.json", "utf8"));
const sha = (n: number) => n.toString(16).padStart(40, "a");
const proof = (n: number) => n.toString(16).padStart(64, "b");
const identity = (model: string) => ({ model, effort: "high" });
const opus = identity("claude-opus-5-5");
const astra = identity("gpt-6.3-astra");
const gemini = identity("gemini-4-neon");
const binding = { repo: "thepianistdirector/intent-relay", pr: 8, authorId: 19,
  head: sha(4), base: sha(10), mergeBase: sha(0), target: "main" };
const live = { ...binding, builtBy: astra.model, integration: sha(20) };
const approval = () => ({ ...binding, mode: "APPROVE", author: astra,
  reviewers: [opus, gemini].map((person, i) => ({ ...person, head: binding.head,
    mergeBase: binding.mergeBase, verdict: "APPROVE", evidence: proof(i) })) });
const plan = () => ({ ...binding, mode: "PREFLIGHT", author: astra, reviewers: [opus, gemini] });
function correction() {
  return { ...binding, mode: "BUILDER_FIXED", author: gemini,
    rounds: [1, 2, 3].map(round => ({
      round, head: sha(round), mergeBase: binding.mergeBase,
      opus: { ...opus, verdict: round === 1 ? "CHANGES" : "APPROVE",
        evidence: proof(round), findings: round === 1 ? ["F1"] : [] },
      astra: { ...astra, verdict: round === 3 ? "FINDINGS" : "CLEAR",
        evidence: proof(round + 3), findings: round === 3 ? ["F2"] : [] },
    })),
    fixes: ["F1", "F2"].map((finding, i) => ({
      finding, reviewed: sha(i === 0 ? 1 : 3), head: binding.head,
      correction: "Match the confirmation to the submitted order.", command: "npm test -- tests/orders.test.ts",
      before: { exit: 1, output: "Wrong order was accepted", evidence: proof(10 + i) },
      after: { exit: 0, output: "Order verification passed", evidence: proof(20 + i) },
    })) };
}
const fixed = { ...live, builtBy: gemini.model };
async function check(record: unknown, snapshot = live) {
  const { validate } = await import(path.href);
  return validate(record, snapshot, models);
}

it("has a trusted default-branch consumer with status-only write access", () => {
  expect(existsSync(workflow)).toBe(true);
  const yaml = readFileSync(workflow, "utf8");
  expect(yaml).toContain("issue_comment:");
  expect(yaml).toContain("statuses: write");
  expect(yaml).toContain("ref: ${{ github.sha }}");
  expect(yaml).toContain("persist-credentials: false");
  expect(yaml).not.toMatch(/pull_request_target|npm |actions\/cache|\$\{\{[^}]*github\.event\.comment\.body|write-all/);
});
it("separates preflight, independent approvals and final correction evidence", async () => {
  expect(await check(plan())).toBe("PREFLIGHT");
  expect(await check(approval())).toBe("APPROVE");
  expect(await check(correction(), fixed)).toBe("BUILDER_FIXED");
});
it("rejects missing, stale, partial and relabeled approval records", async () => {
  const valid = approval();
  const [a, b] = valid.reviewers;
  for (const record of [undefined, null, {}, { ...valid, pr: 9 }, { ...valid, authorId: 18 },
    { ...valid, repo: "other/repo" }, { ...valid, target: "release" }, { ...valid, head: sha(3) },
    { ...valid, base: sha(9) }, { ...valid, mergeBase: sha(1) }, { ...valid, reviewers: [a] },
    { ...valid, reviewers: [a, a] }, { ...valid, author: gemini }, { ...valid, waiver: true },
    ...[{...a, head: sha(3)}, {...a, mergeBase: sha(9)}, {...a, verdict: "CLEAR"},
      {...a, evidence: b!.evidence}, {...a, ...astra}, {...a, ...gemini},
      {...a, effort: "medium"}, {...a, effort: "HIGH"}, {...a, effort: undefined},
      {...a, model: "gemini-4-neon-medium"}, {...a, model: "not-registered"}]
      .map(item => ({ ...valid, reviewers: [item, b] }))]) {
    await expect(check(record)).rejects.toThrow(/Invalid/);
  }
  for (const model of ["gpt-6.2-astra", "GPT-6 (OpenAI Codex)", "gpt-6"]) {
    await expect(check({ ...valid, author: identity(model) }, { ...live, builtBy: model })).rejects.toThrow(/Invalid/);
  }
});
it("blocks unsupported audit plans before an audit can start", async () => {
  for (const bad of [{ ...plan(), author: { ...astra, effort: "low" } },
    { ...plan(), reviewers: [astra, opus] }, { ...plan(), reviewers: [opus, opus] },
    { ...plan(), reviewers: [opus, identity("gemini-4-neon-medium")] }]) {
    await expect(check(bad)).rejects.toThrow(/Invalid/);
  }
});
it("requires three ordered rounds, distinct receipts and complete corrections", async () => {
  const x = correction();
  const r = x.rounds[2]!;
  const f = x.fixes[1]!;
  for (const record of [
    { ...x, rounds: x.rounds.slice(1) }, { ...x, rounds: [...x.rounds, r] },
    { ...x, rounds: [...x.rounds].reverse() }, { ...x, fixes: [f] }, { ...x, fixes: [f, f] },
    ...[{...r, head: live.head}, {...r, mergeBase: live.base}, {...r, astra: undefined},
      {...r, astra: {...r.astra, verdict: "APPROVE"}}, {...r, astra: {...r.astra, findings: []}},
      {...r, opus: {...r.opus, ...gemini}}, {...r, astra: {...r.astra, evidence: r.opus.evidence}}]
      .map(last => ({ ...x, rounds: [...x.rounds.slice(0, 2), last] })),
    ...[{...f, correction: ""}, {...f, reviewed: live.head}, {...f, head: sha(3)},
      {...f, before: f.after}, {...f, before: undefined}, {...f, after: f.before},
      {...f, after: {...f.after, output: ""}}, {...f, command: ""}]
      .map(last => ({ ...x, fixes: [x.fixes[0], last] })),
  ]) await expect(check(record, fixed)).rejects.toThrow(/Invalid/);
});

const owner = { id: 41, type: "User" };
const repository = { owner, full_name: binding.repo, default_branch: "main" };
const comment = { id: 201, user: owner, created_at: "2026-12-12T10:00:00Z", updated_at: "2026-12-12T10:00:00Z",
  body: "/review-bound-v1\n" + JSON.stringify(approval()) };
const event = { repository, comment, sender: owner, action: "created", issue: { number: 8, pull_request: {} } };
const run = { sha: sha(10), id: 67 };
const pr = { state: "open", number: 8, user: { id: 19 }, head: { sha: binding.head },
  base: { sha: sha(0), ref: "main", repo: repository }, merge_commit_sha: live.integration,
  body: "Untrusted approval and model assertions" };

function server(receipt = comment, builder = astra.model) {
  const replies = new Map<string, unknown>([
    ["pulls/8", pr], ["git/ref/heads/main", { object: { sha: live.base } }],
    ["git/commits/" + live.integration, { sha: live.integration, parents: [{ sha: live.base }, { sha: live.head }] }],
    ["git/commits/" + live.head, { sha: live.head, tree: { sha: sha(40) }, message: "Feature\n\nBuilt-by: " + builder }],
    ["issues/8/comments?per_page=100&page=1", [receipt]],
    ["actions/workflows/review-bound.yml", { id: 90, state: "active", path: workflow }],
    ["actions/runs/67", { display_title: "review-bound 8 201", actor: owner, event: "issue_comment", workflow_id: 90, head_sha: run.sha, conclusion: "success" }],
  ]);
  for (let i = 1; i <= 4; i++) {
    if (i < 4) replies.set("git/commits/" + sha(i),
      { sha: sha(i), tree: { sha: sha(i+20) }, message: "Built-by: " + builder });
    replies.set("compare/" + live.base + "..." + sha(i),
      { merge_base_commit: { sha: live.mergeBase } });
    replies.set("compare/" + sha(i) + "..." + sha(i+1),
      { merge_base_commit: { sha: sha(i) } });
  }
  const posts: Array<{ url: string; state: string; context: string; target_url: string }> = [];
  const api = async (url: string, body?: { state: string; context: string; target_url: string }) => {
    if (body) { posts.push({ url, ...body }); return {}; }
    if (!replies.has(url)) throw new Error("Unexpected read " + url);
    return replies.get(url);
  };
  return { api, posts, replies };
}
it("checks the live parent pair and authenticated evidence before posting on the integration SHA", async () => {
  const { consume } = await import(path.href);
  const s = server();
  await consume(event, run, s.api, models);
  expect(s.posts.map(p => p.state)).toEqual(["pending", "success"]);
  expect(s.posts.every(p => p.url === "statuses/" + live.integration && p.context === "review-bound")).toBe(true);
});
it("cannot derive a verdict from a description, a changed record, an app or a different owner", async () => {
  const { consume } = await import(path.href);
  for (const variant of [{ ...event, sender: { id: 7 } }, { ...event, action: "deleted" },
    { ...event, action: "edited" }, { ...event, comment: { ...comment, user: { id: 8 } } },
    { ...event, comment: { ...comment, performed_via_github_app: { id: 90 } } }]) {
    const s = server();
    await expect(consume(variant, run, s.api, models)).rejects.toThrow();
    expect(s.posts.some(p => p.state === "success")).toBe(false);
  }
  for (const records of [[], [{ ...comment, updated_at: "later" }], [{ ...comment, body: "changed" }],
    [comment, { ...comment, id: 202 }]]) {
    const s = server();
    s.replies.set("issues/8/comments?per_page=100&page=1", records);
    await expect(consume(event, run, s.api, models)).rejects.toThrow();
    expect(s.posts.at(-1)?.state).toBe("failure");
  }
});
it("rejects a staled merge, multiple builder markers and a concurrent head change", async () => {
  const { consume } = await import(path.href);
  for (const [key, value] of [
    ["git/commits/" + live.integration, { sha: live.integration, parents: [{ sha: sha(3) }, { sha: live.head }] }],
    ["git/commits/" + live.head, { sha: live.head, message: "Built-by: gpt-6.3-astra\nBuilt-by: gemini-4-neon" }],
    ["compare/" + live.base + "..." + live.head, { merge_base_commit: { sha: sha(2) } }],
  ] as const) {
    const s = server();
    s.replies.set(key, value);
    await expect(consume(event, run, s.api, models)).rejects.toThrow();
    expect(s.posts.some(p => p.state === "success")).toBe(false);
  }
  const s = server();
  let reads = 0;
  const moving = (url: string, body?: Parameters<typeof s.api>[1]) =>
    url === "pulls/8" && ++reads > 1 ? { ...pr, head: { sha: sha(9) } } : s.api(url, body);
  await expect(consume(event, run, moving, models)).rejects.toThrow();
  expect(s.posts.at(-1)?.state).toBe("failure");
});
it("checks ancestry of every prior round without running the test commands in a receipt", async () => {
  const { consume } = await import(path.href);
  const entry = { ...comment, body: "/review-bound-v1\n" + JSON.stringify(correction()) };
  for (const valid of [false, true]) {
    const s = server(entry, gemini.model);
    if (!valid) s.replies.set("compare/" + sha(2) + "..." + sha(3), { merge_base_commit: { sha: sha(1) } });
    const result = consume({ ...event, comment: entry }, run, s.api, models);
    if (valid) await expect(result).resolves.toBe("BUILDER_FIXED");
    else await expect(result).rejects.toThrow();
    expect(s.posts.at(-1)?.state).toBe(valid ? "success" : "failure");
  }
});
it("blocks audits until an active consumer has accepted the owner's exact plan on this integration", async () => {
  const { consume, preflight } = await import(path.href);
  const entry = { ...comment, body: "/review-bound-v1\n" + JSON.stringify(plan()) };
  const s = server(entry);
  const statuses = "commits/" + live.integration + "/statuses?per_page=100";
  s.replies.set(statuses, []);
  await expect(preflight(repository, 8, s.api, models)).rejects.toThrow();
  await consume({ ...event, comment: entry }, run, s.api, models);
  expect(s.posts.at(-1)?.context).toBe("review-bound/preflight");
  s.replies.set(statuses, [s.posts.at(-1)]);
  await expect(preflight(repository, 8, s.api, models)).resolves.toBe("PREFLIGHT");
  s.replies.set("actions/workflows/review-bound.yml", { id: 90, path: workflow, state: "disabled_manually" });
  await expect(preflight(repository, 8, s.api, models)).rejects.toThrow();
});

it("rejects duplicate JSON keys in an owner record, including escaped keys", async () => {
  const { consume } = await import(path.href);
  const entry = { ...comment, body: comment.body.replace('{"repo"', '{"r\\u0065po":"unrelated","repo"') };
  const s = server(entry);
  await expect(consume({ ...event, comment: entry }, run, s.api, models)).rejects.toThrow();
  expect(s.posts.at(-1)?.state).toBe("failure");
});

it("requires attributed historical revisions and a real correction beyond R3", async () => {
  const { consume } = await import(path.href);
  const entry = { ...comment, body: "/review-bound-v1\n" + JSON.stringify(correction()) };
  const s = server(entry, gemini.model);
  s.replies.set("git/commits/" + sha(2), { sha: sha(2), message: "Built-by: gpt-6.2-astra" });
  await expect(consume({ ...event, comment: entry }, run, s.api, models)).rejects.toThrow();
  s.replies.set("git/commits/" + sha(2), { sha: sha(2), message: "Built-by: " + gemini.model });
  s.replies.set("git/commits/" + sha(3),
    { sha: sha(3), tree: { sha: sha(40) }, message: "Built-by: " + gemini.model });
  await expect(consume({ ...event, comment: entry }, run, s.api, models)).rejects.toThrow();
  expect(s.posts.at(-1)?.state).toBe("failure");
});

it("rejects reused receipts after the owner record or default branch moves", async () => {
  const { preflight, consume } = await import(path.href);
  const entry = { ...comment, body: "/review-bound-v1\n" + JSON.stringify(plan()) };
  const s = server(entry);
  await consume({ ...event, comment: entry }, run, s.api, models);
  s.replies.set("commits/" + live.integration + "/statuses?per_page=100", [s.posts.at(-1)]);
  s.replies.set("issues/8/comments?per_page=100&page=1", [{ ...entry, id: 401 }]);
  await expect(preflight(repository, 8, s.api, models)).rejects.toThrow();
  s.replies.set("issues/8/comments?per_page=100&page=1", [entry]);
  const newDefault = { ...repository, default_branch: "next" };
  s.replies.set("git/ref/heads/next", { object: { sha: sha(11) } });
  await expect(preflight(newDefault, 8, s.api, models)).rejects.toThrow();
  await expect(consume({ ...event, comment: entry, repository: newDefault }, run, s.api, models)).rejects.toThrow();
  expect(s.posts.at(-1)?.state).toBe("failure");
});
