#!/usr/bin/env node
// Adapted from thepianistdirector/build-commons@83ac4e327a241276479d77bacda5b25272d54f85.
// MIT notice in review-bound.cjs.
'use strict';
// Read-only. Run from a trusted checkout of the default branch, never a PR.
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { declaration, matchesCommit, ownerRecords, validPlan, sha } = require('./review-bound.cjs');

const repo = 'thepianistdirector/intent-relay';
const workflow = '.github/workflows/review-bound.yml';

function requireCheck(ok, detail) {
  if (!ok) throw new Error(detail);
}

function preflight(args, read) {
  const get = path => read('repos/' + repo + '/' + path);
  const [number, ...roles] = args;
  requireCheck(/^[1-9]\d*$/.test(number) && roles.length === 3, 'Expected PR, author and two reviewers');
  const repository = read('repos/' + repo);
  const owner = repository.owner.id;
  requireCheck(repository.owner.type === 'User' && Number.isSafeInteger(owner) && owner > 0 &&
    repository.owner.login === repo.split('/')[0], 'Missing repository owner');
  const pr = get('pulls/' + number);
  requireCheck(pr.number === Number(number) && pr.state === 'open' && !pr.locked &&
    pr.base.repo.full_name === repo && sha(pr.head.sha) && sha(pr.merge_commit_sha), 'Need an open unlocked PR');
  const tip = get('branches/' + encodeURIComponent(repository.default_branch)).commit.sha;
  const liveTarget = () => get('branches/' + encodeURIComponent(pr.base.ref)).commit.sha;
  const target = liveTarget();
  requireCheck(sha(tip) && sha(target), 'Missing target');
  const merge = get('commits/' + pr.merge_commit_sha);
  requireCheck(merge.sha === pr.merge_commit_sha && merge.parents.length === 2 &&
    merge.parents[0].sha === target && merge.parents[1].sha === pr.head.sha, 'Stale integration');
  const base = get('compare/' + target + '...' + pr.head.sha).merge_base_commit.sha;
  requireCheck(sha(base), 'Missing merge base');
  const consumer = get('actions/workflows/review-bound.yml');
  requireCheck(consumer.path === workflow && consumer.state === 'active', 'Review consumer inactive');
  for (const file of [workflow, '.github/workflows/review-metadata.yml', '.github/review-bound.cjs',
    '.github/review-preflight.cjs', '.github/grouped-reviews.json', '.github/review-models.json']) {
    const remote = get('contents/' + file + '?ref=' + tip);
    requireCheck(readFileSync(join(__dirname, '..', file)).equals(Buffer.from(remote.content, 'base64')),
      'Consumer or model policy differs from the default branch');
  }
  const { models } = JSON.parse(readFileSync(join(__dirname, 'review-models.json'), 'utf8'));
  const declared = declaration(pr, models, owner);
  const source = get('commits/' + pr.head.sha);
  requireCheck(declared && source.sha === pr.head.sha && matchesCommit(declared, source.commit.message),
    'Unverified head author');
  const expected = declared.model === 'external' ? 'external' : declared.model + '@' + declared.effort;
  requireCheck(roles[0] === expected, 'Author declaration does not match the plan');
  requireCheck(read('user').id === owner && repository.permissions?.push, 'Owner receipt path unavailable');
  const latest = () => {
    const comments = [];
    for (let page = 1; page <= 10; page++) {
      const batch = get('issues/' + number + '/comments?per_page=100&page=' + page);
      comments.push(...batch);
      if (batch.length < 100) return [...ownerRecords(comments, repository.owner)].at(-1);
    }
    throw new Error('Incomplete owner history');
  };
  const receipt = latest();
  const [comment, plan] = receipt || [];
  requireCheck(validPlan(plan, { models, author: declared, head: pr.head.sha, base,
    target, branch: pr.base.ref, project: repo, number: pr.number, authorId: pr.user.id }) &&
    plan.reviewers.every((role, index) => role === roles[index + 1]), 'Missing current owner plan');

  // A plan confirms delivery but must leave the single review gate blocked.
  // CI may repeat the unchanged failure receipt. Walk only the contiguous
  // matching statuses, newest first. An intervening block ends the search.
  const prefix = 'https://github.com/' + repo + '/actions/runs/';
  const statuses = () => get('commits/' + pr.merge_commit_sha + '/statuses?per_page=100')
    .filter(item => item.context === 'review-bound');
  const history = statuses();
  let original = false;
  for (const status of history) {
    const id = status.target_url?.slice(prefix.length);
    requireCheck(status.creator?.login === 'github-actions[bot]' &&
      status.target_url === prefix + id && /^[1-9]\d*$/.test(id) &&
      status.state === 'failure' && status.description ===
        'PREFLIGHT receipt ' + comment + '. Need two independent cross-family approvals on this head',
      'No usable review-bound status for this plan');
    const run = get('actions/runs/' + id);
    requireCheck(run.id === Number(id) && run.repository?.full_name === repo &&
      run.workflow_id === consumer.id && run.path === workflow && run.head_sha === tip &&
      run.status === 'completed' && run.conclusion === status.state, 'Unverified consumer run');
    if (run.event === 'workflow_run') continue;
    requireCheck(run.event === 'issue_comment' && run.actor?.id === owner &&
      run.display_title === 'review-bound ' + number + ' ' + comment, 'Wrong owner receipt');
    original = true;
    break;
  }
  requireCheck(original && JSON.stringify(statuses()[0]) === JSON.stringify(history[0]),
    'Missing or superseded owner receipt');
  const current = get('pulls/' + number);
  requireCheck(JSON.stringify(receipt) === JSON.stringify(latest()) && liveTarget() === target &&
    current.merge_commit_sha === pr.merge_commit_sha && current.head.sha === pr.head.sha && current.body === pr.body && current.state === 'open' &&
    !current.locked && current.user.id === pr.user.id && current.base.ref === pr.base.ref &&
    get('branches/' + encodeURIComponent(repository.default_branch)).commit.sha === tip, 'PR changed during preflight');
  return pr.head.sha;
}

if (require.main === module) {
  try {
    const checked = preflight(process.argv.slice(2), route => JSON.parse(execFileSync('gh',
      ['api', '--method', 'GET', route], { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] })));
    console.log('Preflight passed for ' + checked + '. This grants no review or integration approval.');
  } catch (error) {
    console.error('Stop before requesting reviews. ' + (error.status === undefined && !error.code
      ? error.message : 'The required GitHub read failed.'));
    process.exitCode = 1;
  }
}

module.exports = { preflight };
