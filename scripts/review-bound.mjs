import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { requireValid as guard, validate } from "./review-policy.mjs";

export { validate };

const repo = "thepianistdirector/intent-relay";
const prefix = "/review-bound-v1\n";
const workflow = "review-bound.yml";
const runUrl = "https://github.com/" + repo + "/actions/runs/";
const number = n => Number.isSafeInteger(n) && n > 0;
function commit(value) {
  guard(typeof value === "string" && /^[a-f0-9]{40}$/.test(value), "commit");
  return value;
}
function owner(user, repository) {
  return repository.full_name === repo && repository.owner.type === "User" &&
    number(user?.id) && user.type === "User" && user.id === repository.owner.id;
}
const branch = ref => "git/ref/heads/" + ref.split("/").map(encodeURIComponent).join("/");
async function mergeBase(api, base, head) {
  const compare = await api("compare/" + commit(base) + "..." + commit(head));
  return commit(compare.merge_base_commit.sha);
}

// One compact JSON object, generated with JSON.stringify. Duplicate keys, even
// when escaped, cannot survive the round trip.
function parse(body) {
  guard(body.startsWith(prefix), "record prefix");
  const json = body.slice(prefix.length).trim();
  const record = JSON.parse(json);
  guard(JSON.stringify(record) === json, "ambiguous record encoding");
  return record;
}

function builder(source) {
  const markers = source.message.split(/\r?\n/).filter(line => /^\s*built-by\s*:/i.test(line));
  guard(markers.length === 1 && /^Built-by: [a-z0-9.-]+$/.test(markers[0]), "builder marker");
  return markers[0].slice("Built-by: ".length);
}

async function snapshot(api, pr) {
  guard(number(pr), "pull number");
  const pull = await api("pulls/" + pr);
  guard(pull.number === pr && pull.state === "open" && pull.base.repo.full_name === repo &&
    number(pull.user.id), "open pull");
  const head = commit(pull.head.sha);
  const target = pull.base.ref;
  // The pull response can report a comparison ancestor instead of the current target tip.
  const base = commit((await api(branch(target))).object.sha);
  const integration = commit(pull.merge_commit_sha);
  const [merge, source, ancestor] = await Promise.all([
    api("git/commits/" + integration), api("git/commits/" + head), mergeBase(api, base, head),
  ]);
  guard(merge.sha === integration && source.sha === head && merge.parents.length === 2 &&
    merge.parents[0].sha === base && merge.parents[1].sha === head, "integration parents");
  return { repo, pr, authorId: pull.user.id, target, base, head, integration,
    mergeBase: ancestor, builtBy: builder(source), tree: commit(source.tree.sha) };
}

async function latest(api, pr, repository) {
  let last;
  for (let page = 1; page <= 10; page++) {
    const rows = await api("issues/" + pr + "/comments?per_page=100&page=" + page);
    for (const row of rows) {
      if (owner(row.user, repository) && row.body?.startsWith(prefix)) last = row;
    }
    if (rows.length < 100) {
      guard(number(last?.id) && !last.performed_via_github_app && last.created_at &&
        last.updated_at === last.created_at, "owner receipt");
      return last;
    }
  }
  throw new Error("Invalid incomplete receipt history");
}

async function lineage(api, record, live) {
  for (const [i, round] of record.rounds.entries()) {
    const next = record.rounds[i+1]?.head ?? record.head;
    const source = await api("git/commits/" + round.head);
    guard(source.sha === round.head && builder(source) === record.author.model, "historical builder");
    if (i === 2) guard(commit(source.tree.sha) !== live.tree, "unchanged correction tree");
    guard(await mergeBase(api, record.base, round.head) === record.mergeBase, "round merge base");
    if (round.head !== next) guard(await mergeBase(api, round.head, next) === round.head, "round ancestry");
  }
}

// Called only by issue_comment on the default branch. Nothing from the pull is executed.
export async function consume(event, run, api, policy) {
  const { repository, comment, issue } = event;
  guard(issue.pull_request && owner(comment.user, repository) && number(comment.id) &&
    number(run.id) && !comment.performed_via_github_app, "owner event");
  const live = await snapshot(api, issue.number);
  const post = (context, state, description) => api("statuses/" + live.integration,
    { context, state, description, target_url: runUrl + run.id });
  let context = "review-bound";
  try {
    guard(event.action === "created" && owner(event.sender, repository) &&
      comment.body.startsWith(prefix), "new owner record");
    const record = parse(comment.body);
    if (record?.mode === "PREFLIGHT") context += "/preflight";
    await post(context, "pending", "Checking owner evidence");
    const current = await latest(api, live.pr, repository);
    guard(current.id === comment.id && current.body === comment.body, "current receipt");
    const mode = validate(record, live, policy);
    if (mode === "BUILDER_FIXED") await lineage(api, record, live);
    const [updated, receipt, trusted] = await Promise.all([snapshot(api, live.pr),
      latest(api, live.pr, repository), api(branch(repository.default_branch))]);
    guard(isDeepStrictEqual(live, updated) && receipt.id === current.id && receipt.body === current.body &&
      trusted.object.sha === run.sha, "concurrent change");
    await post(context, "success", mode === "BUILDER_FIXED"
      ? "BUILDER_FIXED evidence verified. No approval inferred." : mode + " receipt " + current.id);
    return mode;
  } catch (error) {
    await post(context, "failure", "Review evidence missing, stale or invalid");
    throw error;
  }
}

// Read-only launch check. Require an actual successful run for this exact owner plan.
export async function preflight(repository, pr, api, policy) {
  const live = await snapshot(api, pr);
  const plan = await latest(api, pr, repository);
  guard(validate(parse(plan.body), live, policy) === "PREFLIGHT", "launch plan");
  const [consumer, statuses, trusted] = await Promise.all([
    api("actions/workflows/" + workflow), api("commits/" + live.integration + "/statuses?per_page=100"),
    api(branch(repository.default_branch)),
  ]);
  const status = statuses.find(s => s.context === "review-bound/preflight");
  guard(consumer.state === "active" && consumer.path === ".github/workflows/" + workflow &&
    status?.state === "success" && status.description === "PREFLIGHT receipt " + plan.id &&
    status.target_url?.startsWith(runUrl), "installed receipt path");
  const run = status.target_url.slice(runUrl.length);
  guard(/^[1-9][0-9]*$/.test(run), "workflow run");
  const result = await api("actions/runs/" + run);
  guard(result.workflow_id === consumer.id && result.event === "issue_comment" &&
    result.display_title === "review-bound " + pr + " " + plan.id &&
    result.head_sha === trusted.object.sha && owner(result.actor, repository) &&
    result.conclusion === "success", "working consumer");
  return "PREFLIGHT";
}

async function github(path, payload) {
  const token = process.env.GH_TOKEN;
  const result = await fetch("https://api.github.com/repos/" + repo + (path ? "/" + path : ""), {
    method: payload ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { Accept: "application/vnd.github+json", "Content-Type": "application/json",
      ...(token && { Authorization: "Bearer " + token }) },
    ...(payload && { body: JSON.stringify(payload) }),
  });
  guard(result.ok, "GitHub response " + result.status);
  return result.json();
}

async function main() {
  const policy = JSON.parse(readFileSync(new URL("../.github/review-models.json", import.meta.url), "utf8"));
  const env = process.env;
  if (process.argv[2] === "preflight") {
    return preflight(await github(""), Number(process.argv[3]), github, policy);
  }
  guard(process.argv[2] === "consume" && env.GITHUB_EVENT_NAME === "issue_comment" &&
    env.GITHUB_REPOSITORY === repo && env.GH_TOKEN, "event");
  return consume(JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8")),
    { sha: commit(env.GITHUB_SHA), id: Number(env.GITHUB_RUN_ID) }, github, policy);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(mode => console.log(mode + " evidence checked.")).catch(() => {
    console.error("Review evidence unavailable or invalid. Stop before audit or integration.");
    process.exitCode = 1;
  });
}
