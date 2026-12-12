// Adapted from thepianistdirector/build-commons@83ac4e327a241276479d77bacda5b25272d54f85.
/*
MIT License

Copyright (c) 2026 thepianistdirector

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
'use strict';
const { createHash } = require('node:crypto');

const hash = text => createHash('sha256').update(text).digest('hex');
const digest = value => typeof value === 'string' && !/^0+$/.test(value) && /^[0-9a-f]{64}$/.test(value);
const sha = value => typeof value === 'string' && !/^0+$/.test(value) && /^[0-9a-f]{40}$/.test(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
const high = (effort, model) => effort === 'high' || (model === astra && effort === 'xhigh');
const only = (record, fields) => Object.keys(record).every(key => fields.includes(key));
const common = ['repo', 'pull_number', 'author_id', 'target', 'target_sha', 'head_sha', 'base_sha',
  'pr_body_sha256', 'author_model', 'author_effort', 'round', 'verdict'];
const reviewFields = [...common, 'reviewer_model', 'effort', 'review_id', 'findings', 'evidence_sha256'];
const summaryFields = [...common, 'kind', 'mode', 'quota_evidence_sha256', 'evidence_sha256'];
const correctionFields = [...summaryFields, 'rounds', 'fixes', 'reviewed_parent', 'checks', 'check_run_id'];

function scope(record, binding) {
  return record.repo === binding.project && record.pull_number === binding.number &&
    record.author_id === binding.authorId && record.target === binding.branch &&
    record.target_sha === binding.target;
}

const astra = 'gpt-6.3-astra';
const opus = 'claude-opus-5-5';
const marker = '<!-- review-bound v1 -->';
const families = new Map([[astra, 'openai'], [opus, 'anthropic'],
  ['gemini-4-neon', 'google'], ['gemini-4-neon-high', 'google']]);
function family(models, id) {
  const expected = families.get(id);
  if (expected && Object.hasOwn(models, id) && models[id]?.family === expected && only(models[id], ['family'])) return expected;
}

function matchesCommit(author, source) {
  if (typeof source !== 'string') return false;
  const lines = source.split(/\r?\n/).filter(line => /^\s*built-by\s*:/i.test(line));
  const efforts = source.split(/\r?\n/).filter(line => /^\s*built-by-effort\s*:/i.test(line));
  if (author.model === 'external') return !lines.length && !efforts.length;
  if (efforts.length && (efforts.length !== 1 || efforts[0] !== 'Built-by-effort: ' + author.effort)) return false;
  return lines.length === 1 && lines[0] === 'Built-by: ' + author.model;
}

// The declaration is a consistency check. Only an owner record can attest it.
function declaration(pr, models, ownerId) {
  const body = pr.body || '';
  const lines = body.split(/\r?\n/);
  const field = prefix => lines.filter(line => line.startsWith(prefix)).map(line => line.slice(prefix.length).trim());
  if (lines.some(line => /^\s*built-by(?:-effort)?\s*:/i.test(line) &&
      !/^Built-by(?:-effort)?: /.test(line))) return;
  const names = field('Built-by:');
  const efforts = field('Built-by-effort:');
  if (!names.length && pr.user?.id && pr.user.id !== ownerId && !efforts.length) {
    return { model: 'external', family: 'external', body: hash(body.trim()) };
  }
  const model = names[0];
  const author = family(models, model);
  if (names.length !== 1 || !author || efforts.length > 1) return;
  if (!high(efforts[0], model)) return;
  return { model, family: author, effort: efforts[0], body: hash(body.trim()) };
}

function ownerRecords(comments, owner) {
  const result = new Map();
  for (const comment of comments) {
    if (comment.user?.id !== owner.id || comment.user.login?.toLowerCase() !== owner.login.toLowerCase()) continue;
    const body = comment.body?.trimStart();
    if (!body?.startsWith(marker)) continue;
    if (comment.performed_via_github_app || comment.user.type !== 'User' ||
        !Number.isSafeInteger(comment.id) || comment.id <= 0 || result.has(comment.id) ||
        !text(comment.created_at) || comment.created_at !== comment.updated_at)
      throw new Error('Expected distinct, unedited owner records');
    const block = /^\s*```json\s*([\s\S]*?)```\s*$/.exec(body.slice(marker.length));
    // Keep the position of invalid evidence so it cannot be the last
    // attestation or silently leave an old grouped receipt in force.
    result.set(comment.id, {});
    if (!block) continue;
    try {
      const raw = block[1].trim();
      const entry = JSON.parse(raw);
      // Preserve the existing duplicate-key guard, allowing indentation outside strings.
      if (JSON.stringify(entry) !== raw.replace(/"(?:\\.|[^"\\])*"|\s+/g,
          token => token[0] === '"' ? token : '')) continue;
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      result.set(comment.id, entry);
    } catch { /* A malformed record cannot supply a vote. */ }
  }
  return new Map([...result].sort(([left], [right]) => left - right));
}

// Comment bodies can disappear. This workflow's issue_comment run numbers
// survive edits, deletion and regeneration of a test merge. Only the numeric
// event metadata in the trusted workflow title is used. A retry of an old run
// keeps its original number, so it cannot make an old vote fresh.
async function currentRecords(github, repo, number, owner) {
  const comments = await github.paginate(github.rest.issues.listComments,
    { ...repo, issue_number: number, per_page: 100 });
  const records = ownerRecords(comments, owner);
  if (!records.size) return records;
  const events = await github.paginate(github.rest.actions.listWorkflowRuns, {
    ...repo, workflow_id: 'review-bound.yml', event: 'issue_comment', per_page: 100
  });
  const created = new Map();
  let withdrawn = 0;
  const prefix = 'review-bound ' + number + ' ';
  for (const event of events) {
    if (!event.display_title?.startsWith(prefix)) continue;
    const match = /^([1-9]\d*)(?: (edited|deleted))?$/.exec(event.display_title.slice(prefix.length));
    if (!match || event.repository?.full_name !== repo.owner + '/' + repo.repo ||
        event.path !== '.github/workflows/review-bound.yml' || event.event !== 'issue_comment' ||
        !Number.isSafeInteger(event.run_number) || event.run_number <= 0 ||
        !Number.isSafeInteger(Number(match[1]))) throw new Error('Unverified comment history');
    const id = Number(match[1]);
    if (match[2]) {
      // The workflow marks only changes to owner comments. A moderator may
      // perform the deletion. Even a cancelled job invalidates earlier votes.
      withdrawn = Math.max(withdrawn, event.run_number);
    } else if (records.has(id)) {
      if (event.actor?.id !== owner.id || created.has(id)) throw new Error('Unverified original comment');
      created.set(id, event.run_number);
    }
  }
  for (const id of records.keys()) {
    if (!created.has(id)) throw new Error('Missing original comment run');
    if (created.get(id) <= withdrawn) records.delete(id);
  }
  return records;
}

// A correction is a disposition, never a vote. Resolve the referenced owner
// comments in this PR instead of accepting verdicts copied into a summary.
async function correction(record, records, binding, compare) {
  const { models, author, head, target } = binding;
  if (!only(record, correctionFields) || record.round !== 3 || record.reviewer_model !== undefined || !digest(record.evidence_sha256) ||
      !Array.isArray(record.rounds) || record.rounds.length !== 3 ||
      !Array.isArray(record.fixes) || !record.fixes.length) return false;
  const findings = new Map();
  let prior;
  let lastId = 0;
  const proofs = new Set([record.evidence_sha256, record.quota_evidence_sha256]);
  for (const [i, step] of record.rounds.entries()) {
    if (step?.round !== i + 1 || !sha(step.head_sha) || !sha(step.base_sha) ||
        step.base_sha !== binding.base || step.head_sha === head ||
        !only(step, ['round','head_sha','base_sha','technical','supplementary'])) return false;
    if (prior && prior !== step.head_sha) {
      const lineage = await compare(prior, step.head_sha);
      if (lineage.status !== 'ahead' || lineage.merge_base_commit?.sha !== prior) return false;
    }
    if ((await compare(target, step.head_sha)).merge_base_commit?.sha !== step.base_sha) return false;
    prior = step.head_sha;
    if (!(lastId < step.technical && step.technical < step.supplementary) ||
        !Number.isSafeInteger(step.technical) || !Number.isSafeInteger(step.supplementary)) return false;
    lastId = step.supplementary;
    const { data: source } = await binding.github.rest.repos.getCommit({ ...binding.repo, ref: prior });
    if (source.sha !== prior || !matchesCommit(author, source.commit.message) ||
        (i === 2 && (!sha(source.commit.tree.sha) || source.commit.tree.sha === binding.tree))) return false;
    const technical = records.get(step.technical);
    const supplementary = records.get(step.supplementary);
    if (!['CHANGES', 'NEEDS_EVIDENCE', 'APPROVE'].includes(technical?.verdict) ||
        !['FINDINGS', 'CLEAR'].includes(supplementary?.verdict) ||
        technical.reviewer_model !== opus || supplementary.reviewer_model !== astra ||
        technical.pr_body_sha256 !== supplementary.pr_body_sha256 ||
        family(models, technical.reviewer_model) === author.family ||
        technical.reviewer_model === supplementary.reviewer_model) return false;
    for (const review of [technical, supplementary]) {
      if (!scope(review, binding) || !only(review, reviewFields) || review.round !== step.round || review.head_sha !== step.head_sha || review.base_sha !== step.base_sha ||
          review.author_model !== author.model || review.author_effort !== author.effort ||
          !digest(review.pr_body_sha256) || !family(models, review.reviewer_model) || !high(review.effort, review.reviewer_model) ||
          !Array.isArray(review.findings) || !review.findings.every(text)) return false;
      if (['CHANGES', 'FINDINGS', 'NEEDS_EVIDENCE'].includes(review.verdict) && !review.findings.length) return false;
      if (!digest(review.review_id) || proofs.has(review.review_id) ||
          (['CLEAR','APPROVE'].includes(review.verdict) && review.findings.length)) return false;
      proofs.add(review.review_id);
      for (const id of review.findings) {
        if (id.trim() !== id || findings.has(id)) return false;
        findings.set(id, prior);
      }
    }
  }
  const final = record.rounds[2];
  const lineage = await compare(prior, head);
  if (lineage.status !== 'ahead' || lineage.merge_base_commit?.sha !== prior ||
      !(records.get(final.technical).findings.length || records.get(final.supplementary).findings.length)) return false;
  for (const fix of record.fixes) {
    if (!fix || !only(fix, ['id','reviewed','head','finding','test','correction','before','after',
      'before_exit','after_exit','before_sha256','after_sha256']) ||
        fix.head !== head || fix.reviewed !== findings.get(fix.id) ||
        !Number.isSafeInteger(fix.before_exit) || fix.before_exit <= 0 || fix.after_exit !== 0) return false;
    for (const evidence of [fix.before_sha256, fix.after_sha256]) {
      if (!digest(evidence) || proofs.has(evidence)) return false;
      proofs.add(evidence);
    }
    if (!findings.delete(fix?.id) || !text(fix.finding) || !text(fix.test) ||
        !text(fix.correction) || !text(fix.before) ||
        !text(fix.after) || fix.before.trim() === fix.after.trim()) return false;
  }
  return findings.size === 0;
}

// An outage is a positive owner attestation, never inferred from missing
// reviews. The two referenced comments remain independent evidence objects.
// This path covers Astra-authored work in the approved historical campaign.
function outagePair(record, records, binding, id) {
  const { author, head, target, base, number, project, models } = binding;
  if (number === 124 || !binding.internal || record.mode !== 'neon-quota-outage' || record.repo !== project ||
      record.pull_number !== number || record.target_sha !== target ||
      record.head_sha !== head || record.base_sha !== base ||
      record.pr_body_sha256 !== author.body || record.author_model !== author.model ||
      author.model !== astra || !high(author.effort, author.model) || record.author_effort !== author.effort ||
      family(models, opus) !== 'anthropic' || family(models, astra) !== 'openai' ||
      record.reviewer_model !== undefined || !digest(record.quota_evidence_sha256) ||
      !digest(record.evidence_sha256) || record.quota_evidence_sha256 === record.evidence_sha256 ||
      !Number.isInteger(record.round) || record.round < 1 || record.round > 3) return false;
  const fixed = record.kind === 'builder_correction' && record.verdict === 'BUILDER_FIXED';
  if (!fixed && (!only(record, [...summaryFields, 'technical', 'supplementary']) ||
      record.kind !== 'grouped_review' || record.verdict !== 'RECORDED')) return false;
  const steps = fixed ? record.rounds : [record];
  if (!Array.isArray(steps) || steps.length !== (fixed ? 3 : 1)) return false;
  const archive = binding.archive;
  const pinned = archive?.pulls?.[number];
  if (archive?.repository !== project || !pinned || pinned.base !== base || record.round !== 3 ||
      pinned.candidate !== head || pinned.digest !== record.evidence_sha256 ||
      archive.quotaEvidence !== record.quota_evidence_sha256 || pinned.round !== record.round ||
      pinned.reviewed !== steps.at(-1)?.head_sha || pinned.base !== steps.at(-1)?.base_sha) return false;
  const sources = new Set([record.evidence_sha256, record.quota_evidence_sha256]);
  const references = new Set([id]);
  let previous = 0;
  for (const step of steps) {
    for (const [ref, model] of [[step.technical, opus], [step.supplementary, astra]]) {
      const row = records.get(ref);
      const expected = archive.sources?.[step.round]?.[model === opus ? 'opus' : 'astra'];
      if (!Number.isSafeInteger(ref) || ref <= previous || ref >= id || !row ||
          !scope(row, binding) || !only(row, reviewFields) || row.reviewer_model !== model || !high(row.effort, model) ||
          !digest(row.review_id) || row.review_id !== expected || sources.has(row.review_id) ||
          row.author_model !== author.model || row.author_effort !== author.effort ||
          row.round !== step.round || row.base_sha !== step.base_sha ||
          row.head_sha !== step.head_sha || !Array.isArray(row.findings)) return false;
      if (!fixed && (row.pr_body_sha256 !== author.body || row.evidence_sha256 !== record.evidence_sha256 ||
          row.findings.length || row.verdict !== (model === opus ? 'APPROVE' : 'CLEAR'))) return false;
      sources.add(row.review_id);
      references.add(ref);
      previous = ref;
    }
  }
  const last = steps.at(-1);
  if (records.get(last.technical).verdict !== pinned.opus ||
      records.get(last.supplementary).verdict !== pinned.astra ||
      records.get(last.technical).verdict !== 'APPROVE' ||
      records.get(last.technical).findings.length ||
      records.get(last.supplementary).verdict === 'UNVERIFIED') return false;
  // A later objection, revocation or replacement invalidates the receipt.
  for (const [key, row] of records) {
    if (!references.has(key) && (key > steps[0].technical ||
        (row.head_sha === head && !validPlan(row, binding)))) return false;
  }
  return true;
}

async function verifiedFix(record, binding) {
  if (!text(record.checks) || !Number.isSafeInteger(record.check_run_id) || record.check_run_id <= 0 ||
      record.reviewed_parent !== record.rounds[2].head_sha) return false;
  const { repo, github, head, number, project } = binding;
  const { data: commit } = await github.rest.repos.getCommit({ ...repo, ref: head });
  if (commit.sha !== head || commit.parents.length !== 1 || commit.parents[0].sha !== record.reviewed_parent)
    return false;
  const { data: run } = await github.rest.actions.getWorkflowRun({ ...repo, run_id: record.check_run_id });
  const { data: ci } = await github.rest.actions.getWorkflow({ ...repo, workflow_id: 'ci.yml' });
  return ci.state === 'active' && ci.path === '.github/workflows/ci.yml' &&
    Number.isSafeInteger(ci.id) && run.workflow_id === ci.id && run.repository?.full_name === project &&
    run.id === record.check_run_id && run.event === 'pull_request' &&
    run.path === '.github/workflows/ci.yml' && run.head_sha === head &&
    run.head_repository?.full_name === project && run.status === 'completed' &&
    run.conclusion === 'success' && run.pull_requests.some(p => p.number === number &&
      p.head?.sha === head && p.base?.ref === binding.branch && p.base.sha === binding.target);
}

function validPlan(record, binding) {
  const { author, models, head, base } = binding;
  if (record?.kind !== 'preflight' || record.verdict !== 'PREFLIGHT' ||
      !only(record, [...common, 'kind', 'reviewers']) || !scope(record, binding) ||
      record.head_sha !== head || record.base_sha !== base || record.pr_body_sha256 !== author.body ||
      record.author_model !== author.model || record.author_effort !== author.effort ||
      ![1, 2, 3].includes(record.round) ||
      !Array.isArray(record.reviewers) || record.reviewers.length !== 2) return false;
  const roles = new Set([author.family]);
  for (const role of record.reviewers) {
    if (typeof role !== 'string') return false;
    const [model, effort, ...extra] = role.split('@');
    const name = family(models, model);
    if (!name || extra.length || !high(effort, model)) return false;
    roles.add(name);
  }
  return roles.size === 3;
}

async function decision(records, binding, compare) {
  const { author, head, base, models } = binding;
  const approvals = new Map();
  let fixed;
  for (const [id, rec] of records) {
    if (!sha(rec.head_sha)) {
      if (rec.verdict === 'BUILDER_FIXED') return [false, 'Invalid correction head'];
      // An unparseable owner record cannot be attributed to a reviewer.
      // Only fresh, complete votes after this point may count.
      approvals.clear();
      continue;
    }
    if (rec.head_sha !== head) continue;
    const bound = scope(rec, binding) && rec.base_sha === base && rec.pr_body_sha256 === author.body &&
      rec.author_model === author.model &&
      Number.isInteger(rec.round) && rec.round >= 1 && rec.round <= 3;
    if (rec.verdict === 'BUILDER_FIXED') {
      if (fixed !== undefined) return [false, 'Conflicting correction records'];
      fixed = bound && rec.rounds?.[2]?.supplementary < id && rec.author_effort === author.effort && await correction(rec, records, binding, compare);
      continue;
    }
    if (rec.kind === 'grouped_review' && rec.verdict === 'RECORDED' &&
        rec.reviewer_model === undefined && bound) continue;
    const reviewer = family(models, rec.reviewer_model);
    if (!reviewer) {
      // A current owner objection with no identifiable family invalidates
      // the accumulated votes. It cannot silently preserve a prior pass.
      approvals.clear();
      continue;
    }
    if (reviewer === author.family) continue;
    if (!bound) {
      approvals.delete(reviewer);
      continue;
    }
    // A later objection revokes approval even if effort is missing or low.
    if (!only(rec, reviewFields) || rec.verdict !== 'APPROVE' || !digest(rec.review_id) ||
        (rec.findings !== undefined && (!Array.isArray(rec.findings) || rec.findings.length)) ||
        rec.reviewer_model === 'gemini-4-neon-medium' || !high(rec.effort, rec.reviewer_model) || rec.author_effort !== author.effort) {
      approvals.delete(reviewer);
    } else approvals.set(reviewer, rec);
  }
  if (fixed === false) return [false, 'Incomplete BUILDER_FIXED record'];
  const prefix = fixed ? 'BUILDER_FIXED recorded. ' : '';
  if (approvals.size < 2) {
    const [id, last] = [...records].at(-1) || [];
    if (validPlan(last, binding))
      return [false, 'PREFLIGHT receipt ' + id + '. Need two independent cross-family approvals on this head'];
    if (last && outagePair(last, records, binding, id)) {
      if (fixed === undefined && last.kind === 'grouped_review' && approvals.get('anthropic')?.reviewer_model === opus)
        return [true, 'Owner-attested outage: independent Opus approval and supplemental Astra audit'];
      if (fixed && last.kind === 'builder_correction' && await verifiedFix(last, binding))
        return [true, 'BUILDER_FIXED verified against reviewed parent and CI during documented outage'];
    }
  }
  if (approvals.size < 2) return [false, prefix + 'Need two independent cross-family approvals on this head'];
  const votes = [...approvals.values()];
  if (new Set(votes.map(v => v.review_id)).size !== votes.length) return [false, 'Repeated receipt'];
  return [true, prefix + 'Approved by ' + votes.map(v => v.reviewer_model).join(' + ')];
}

async function verify({ github, context, core }) {
  const repo = context.repo;
  const { payload, sha: trusted } = context;
  const owner = payload.repository.owner;
  if (owner.type !== 'User' || !sha(trusted) || !Number.isSafeInteger(owner.id) ||
      owner.id <= 0 || owner.login.toLowerCase() !== repo.owner.toLowerCase()) {
    throw new Error('Missing trusted repository identity');
  }
  const { pulls, repos } = github.rest;
  const get = async number => (await pulls.get({ ...repo, pull_number: number })).data;
  const open = async () => github.paginate(pulls.list, { ...repo, state: 'open', per_page: 100 });
  let number;
  if (context.eventName === 'issue_comment' && payload.issue?.pull_request) {
    number = payload.issue.number;
  } else if (context.eventName === 'workflow_run' && payload.workflow_run.event === 'pull_request') {
    // A completed run is only a wake-up signal. Do not trust the run's PR
    // numbers, artifacts, conclusion or checkout for the verdict.
    const trigger = payload.workflow_run.head_sha;
    if (!sha(trigger)) return;
    const matches = (await open()).filter(p => p.head.sha === trigger);
    if (!matches.length) return;
    number = matches[0].number;
  } else return;
  const pr = await get(number);
  if (pr.state !== 'open' || pr.merged) return;
  if (pr.number !== number || !Number.isSafeInteger(pr.user?.id) || pr.user.id <= 0)
    throw new Error('Missing PR identity');
  const head = pr.head.sha;
  if (!sha(head) || (context.eventName === 'workflow_run' && head !== payload.workflow_run.head_sha)) return;
  const readBranch = async branch => (await repos.getBranch({ ...repo, branch })).data.commit.sha;
  const compare = async (left, right) =>
    (await repos.compareCommitsWithBasehead({ ...repo, basehead: left + '...' + right })).data;
  const readRecords = () => currentRecords(github, repo, number, owner);
  const defaultBranch = payload.repository.default_branch;
  let pass = false;
  let message = 'Could not verify review evidence';
  let target, records;
  let integration;
  try {
    if (pr.base.repo.full_name !== repo.owner + '/' + repo.repo || (await readBranch(defaultBranch)) !== trusted) {
      throw new Error('Untrusted revision');
    }
    // A stacked PR's cached base.sha may be the earlier common ancestor.
    target = await readBranch(pr.base.ref);
    if (!sha(target)) throw new Error('Missing live target');
    const base = (await compare(target, head)).merge_base_commit?.sha;
    if (!sha(base)) throw new Error('Missing merge base');
    const { data: source } = await repos.getCommit({ ...repo, ref: head });
    if (source.sha !== head || !sha(source.commit.tree.sha) || !sha(pr.merge_commit_sha))
      throw new Error('Missing commit');
    const { data: merge } = await repos.getCommit({ ...repo, ref: pr.merge_commit_sha });
    if (merge.sha !== pr.merge_commit_sha || merge.parents.length !== 2 ||
        merge.parents[0].sha !== target || merge.parents[1].sha !== head)
      throw new Error('Stale integration');
    integration = merge.sha;
    const { data } = await repos.getContent({ ...repo, path: '.github/review-models.json', ref: trusted });
    const { models, version } = JSON.parse(Buffer.from(data.content, 'base64').toString('utf8'));
    if (version !== 1) throw new Error('Unsupported registry');
    const { data: archiveFile } = await repos.getContent({ ...repo, path: '.github/grouped-reviews.json', ref: trusted });
    const archive = JSON.parse(Buffer.from(archiveFile.content, 'base64').toString('utf8') || '{}');
    const author = declaration(pr, models, owner.id);
    if (!author || !matchesCommit(author, source.commit.message)) message = 'Missing or unsupported author identity or effort';
    else {
      records = await readRecords();
      const comment = payload.comment;
      if (context.eventName === 'issue_comment' && comment?.user?.id === owner.id &&
          [comment.body, payload.changes?.body?.from].some(body => body?.trimStart().startsWith(marker))) {
        if (payload.action !== 'created' || payload.sender?.id !== owner.id ||
            comment.performed_via_github_app || !records.has(comment.id) ||
            JSON.stringify(ownerRecords([comment], owner).get(comment.id)) !== JSON.stringify(records.get(comment.id)))
          throw new Error('Owner record changed or disappeared');
      }
      [pass, message] = await decision(records, {
        authorId: pr.user.id, branch: pr.base.ref,
        author, head, base, target, models, archive, tree: source.commit.tree.sha,
        internal: pr.user.id === owner.id && pr.head.repo?.full_name === pr.base.repo.full_name, github, repo, number, project: repo.owner + '/' + repo.repo
      }, compare);
    }
    if (pass || message.startsWith('PREFLIGHT receipt ')) {
      const candidates = (await open()).filter(p => p.head.sha === head);
      if (candidates.length !== 1 || candidates[0].number !== number ||
          await readBranch(defaultBranch) !== trusted || await readBranch(pr.base.ref) !== target ||
          JSON.stringify([...(await readRecords())]) !== JSON.stringify([...records])) {
        pass = false;
        message = 'Ambiguous head or changed evidence';
      }
    }
  } catch {
    pass = false;
    message = 'Could not verify trusted policy, revision or review records';
  }
  // Never publish on a guessed merge, an unverified commit or a bare head.
  if (!integration) return core.setFailed(message);
  const current = await get(number);
  if (current.state !== 'open' || current.merged || current.head.sha !== head) return;
  if (current.merge_commit_sha !== pr.merge_commit_sha || current.body !== pr.body || current.base.ref !== pr.base.ref ||
      current.base.repo.full_name !== pr.base.repo.full_name || current.head.repo?.full_name !== pr.head.repo?.full_name ||
      current.user.id !== pr.user.id) {
    pass = false;
    message = 'PR changed during verification';
  }
  const description = message.slice(0, 140);
  await repos.createCommitStatus({ ...repo, sha: integration, state: pass ? 'success' : 'failure',
    context: 'review-bound', description,
    target_url: 'https://github.com/' + repo.owner + '/' + repo.repo + '/actions/runs/' + context.runId });
  if (!pass) core.setFailed(description);
  else core.info(description);
}

module.exports = { verify, declaration, matchesCommit, ownerRecords, validPlan, sha };
