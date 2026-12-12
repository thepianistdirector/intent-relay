// Adapted from build-commons@83ac4e3. MIT notice in .github/review-bound.cjs.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';

const { preflight } = createRequire(import.meta.url)('../.github/review-preflight.cjs');
const repo = 'thepianistdirector/intent-relay';
const path = '.github/workflows/review-bound.yml';
const head = 'a'.repeat(40);
const tip = 'b'.repeat(40);
const author = 'gpt-6.3-astra';
const opus = 'claude-opus-5-5';
const neon = 'gemini-4-neon';
const args = ['41', author + '@high', opus + '@high', neon + '@high'];
const merge = 'c'.repeat(40);
const owner = { id: 7, login: repo.split('/')[0], type: 'User' };
const pr = { merge_commit_sha: merge, head: { sha: head }, state: 'open', number: 41, base: { ref: 'main', repo: { full_name: repo } }, locked: false, user: { id: 7 },
  body: 'Built-by: ' + author + '\nBuilt-by-effort: high' };
function ownerPlan(p = pr, extra = {}) {
  const record = {kind:'preflight', verdict:'PREFLIGHT', round:1, repo, pull_number:41, author_id:p.user.id,
    target:'main', target_sha:tip, head_sha:head, base_sha:tip,
    pr_body_sha256:createHash('sha256').update(p.body).digest('hex'),
    author_model:p.user.id===7 ? author : 'external', author_effort:p.user.id===7 ? 'high' : undefined,
    reviewers:args.slice(2), ...extra};
  const fence = String.fromCharCode(96).repeat(3);
  return {id:12, user:owner, created_at:'now', updated_at:'now',
    body:'<!-- review-bound v1 -->\n'+fence+'json\n'+JSON.stringify(record)+'\n'+fence};
}
const url = 'https://github.com/' + repo + '/actions/runs/15';
const status = { state: 'failure', creator: { login: 'github-actions[bot]' }, context: 'review-bound',
  target_url: url, description: 'PREFLIGHT receipt 12. Need two independent cross-family approvals on this head' };
const run = { id:15, actor:owner, display_title:'review-bound 41 12', repository:{full_name:repo},
  path, head_sha: tip, event: 'issue_comment', status: 'completed', conclusion: 'failure', workflow_id: 10 };
function read(changes: Record<string, unknown> = {}) {
  const api: Record<string, unknown> = {
    ['commits/'+head]: { sha: head, commit: { message: pr.body } },
    user: { id: 7 }, ['repos/' + repo]: { owner, default_branch: 'main', permissions: { push: true } },
    'branches/main': { commit: { sha: tip } }, 'pulls/41': pr, 'issues/41/comments?per_page=100&page=1': [ownerPlan()],
    ['commits/'+merge]: {sha:merge, parents:[{sha:tip},{sha:head}]},
    ['compare/'+tip+'...'+head]: {merge_base_commit:{sha:tip}},
    'actions/workflows/review-bound.yml': { id: 10, path, state: 'active' },
    ['commits/' + merge + '/statuses?per_page=100']: [status], 'actions/runs/15': run, ...changes
  };
  return (route: string) => {
    const key = route.replace('repos/' + repo + '/', '');
    if (Object.hasOwn(api, key)) return api[key];
    if (key.startsWith('contents/') && key.endsWith('?ref=' + tip)) {
      return { content: readFileSync(key.slice(9).split('?')[0]!).toString('base64') };
    }
    throw new Error('Unexpected request ' + key);
  };
}

it('requires an installed reader, live status and owner receipt path before spending a round', () => {
  expect(preflight(args, read())).toBe(head);
  for (const change of [
    { user: { id: 8 } }, { 'pulls/41': { ...pr, locked: true } },
    { 'issues/41/comments?per_page=100&page=1': [] },
    { 'issues/41/comments?per_page=100&page=1': [ownerPlan(pr, {reviewers:[neon+'@high',neon+'@high']})] },
    { 'issues/41/comments?per_page=100&page=1': [ownerPlan(pr, {target_sha:head})] },
    { 'issues/41/comments?per_page=100&page=1': [{...ownerPlan(), updated_at:'later'}] },
    { ['commits/'+merge]: {sha:merge,parents:[{sha:head},{sha:tip}]} },
    { ['compare/'+tip+'...'+head]: {merge_base_commit:{sha:head}} },
    { 'actions/runs/15': { ...run, actor:{id:8} } },
    { 'actions/runs/15': { ...run, display_title:'review-bound 41 11' } },
    { 'actions/workflows/review-bound.yml': { path, state: 'disabled' } },
    { ['contents/' + path + '?ref=' + tip]: { content: '' } },
    { ['commits/' + merge + '/statuses?per_page=100']: [] },
    { ['commits/' + merge + '/statuses?per_page=100']: [{ ...status, target_url: url + '/other' }] },
    { 'actions/runs/15': { ...run, conclusion: 'startup_failure' } },
    { 'actions/runs/15': { ...run, path: '.github/workflows/ci.yml' } }
  ]) expect(() => preflight(args, read(change))).toThrow();
});

it('blocks aliases, low effort, self-review, duplicate families and partial plans', () => {
  for (const plan of [args.slice(0, 3), [...args.slice(0, 3), opus + '@high'],
    [...args.slice(0, 3), author + '@high'], [...args.slice(0, 3), neon + '@low'],
    ['41', 'codex@high', ...args.slice(2)], ['41', author + '@xhigh', ...args.slice(2)]]) {
    expect(() => preflight(plan, read())).toThrow();
  }
});

it('checks external contributors separately from registered model authors', () => {
  const external = { ...pr, user: { id: 9 }, body: 'An external contribution' };
  const plan = ['41', 'external', opus + '@high', neon + '@high'];
  expect(preflight(plan, read({ 'pulls/41': external, 'issues/41/comments?per_page=100&page=1':[ownerPlan(external)], ['commits/'+head]: {sha:head, commit:{message: 'Contribution'}} }))).toBe(head);
  expect(() => preflight(plan, read())).toThrow();
  expect(() => preflight(plan, read({ 'pulls/41': { ...external, user: { id: 7 } } }))).toThrow();
  expect(() => preflight(['41','external',opus+'@high',opus+'@high'], read({ 'pulls/41': external }))).toThrow();
  expect(() => preflight([...args.slice(0, 3), neon + '-medium@high'], read())).toThrow();
  expect(() => preflight([...args.slice(0, 3), neon + '-medium@medium'], read())).toThrow();
});

it('F3 preserves an owner preflight across matching CI notifications without skipping a later block', () => {
  const follow = { ...status, target_url: url.replace('/15','/16') };
  const notification = { ...run, id:16, event:'workflow_run', display_title:'review-bound 51 16', actor:{id:99} };
  const evaluate = (history: object[], change = {}) => preflight(args, read({
    ['commits/' + merge + '/statuses?per_page=100']: history,
    'actions/runs/16': {...notification, ...change}
  }));
  expect(evaluate([follow,status])).toBe(head);
  expect(() => evaluate([follow])).toThrow();
  expect(() => evaluate([follow,{...status,description:'Evidence withdrawn'},status])).toThrow();
  for (const change of [{head_sha:head}, {workflow_id:18}, {id:17}, {conclusion:'success'},
    {event:'push'}, {event:'issue_comment'}, {repository:{full_name:'wrong/project'}}]) {
    expect(() => evaluate([follow,status], change)).toThrow();
  }
  expect(() => evaluate([{...follow,creator:{login:'other'}},status])).toThrow();
});
