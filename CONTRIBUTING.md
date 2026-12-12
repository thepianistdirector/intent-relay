# Contribute one observable change

For the portable order, [test a stale proposal](docs/continuity.md#review-the-price-change) in [#123](https://github.com/thepianistdirector/intent-relay/pull/123). For the earlier rehearsal, start by [reproducing the supplier change](docs/reservation.md#test-the-integration-draft) in the integration draft. Try changing only the destination. A useful review includes the commit, commands, expected rejection, actual output and whether the log contains any provider write. For contract work, [review the linter draft](https://github.com/thepianistdirector/intent-relay/pull/115) against [IR-Q56](https://github.com/thepianistdirector/intent-relay/issues/66). Check which field and fix it reports for a missing precondition.

## Before writing code

1. Check the [live brief and claim](https://tanduna.com/projects/intent-relay/quests), [open PRs](https://github.com/thepianistdirector/intent-relay/pulls) and the matching issue. Coordinate on the issue before larger work. An available task may already have a GitHub draft.
2. Find the ID in [quests.json](tanduna/quests.json). Read its first step, exclusions, paths, checks and deliverable. Resolve retired IDs through `supersededQuests`. Check each dependency has merged into main. The [wave map](tanduna/quarter-plan.json) includes public task IDs. IR-Q08 and IR-Q10 remain outside the published quarter. The catalogue’s first steps are suggestions for local review.
3. Treat the saved Tanduna revision as binding for submissions. Check its model, effort, skills, base and review requirements. The catalogue adds proposed prerequisites where implementation needs them. In particular, the scenario server needs fault injection, the signing footer needs rendering, the crash test needs a surviving provider, triage needs identity, the SDK example needs its CLI and guide, Slack needs IR-Q01 and the final catalogue needs adapter results. Resolve discrepancies before claiming.
4. Read [AGENTS.md](AGENTS.md) and [the validation skill](.agents/skills/intent-relay-validation/SKILL.md). The original TASKS.md, project-plan.json and task-contracts.json preserve earlier planning history. [Progress](PROGRESS.md) records what actually merged.

## Reproduce the failure and the fix

Branch from current main. Keep one outcome per worktree and draft PR. Aim for fewer than 500 changed lines. Explain larger changes. Use only synthetic data and local fixtures. No real sends, secrets, shared credentials or production writes.

```bash
npm ci
npm run hygiene
node scripts/validate-quests.mjs --self-test
node scripts/validate-quests.mjs
node scripts/validate-roadmap.mjs --self-test
node scripts/validate-roadmap.mjs
npm run typecheck
npm test
```

Keep a failing test first, then rerun the quest's `testCommand` and the full checks above. Future test paths describe acceptance work. A missing file is never a passing result. Include the inputs, expected and observed effects, before/after output and any unrun checks in the PR.

Bind approvals to targets, arguments and preconditions. Ask the provider after an ambiguous send. Show what was released, what remains and who needs to act. Never claim an irreversible action was undone.

## Review and licence

Link the quest and issue. Record actual authorship and evidence per AGENTS.md. Two independent cross-family approvals on the current head and green CI are required before merge. Recheck after every push. Verify the merged result before reporting completion.

The repository owner stewards contributions under [GNU AGPL-3.0](LICENSE). Contribute only material you can license and check dependency compatibility before adoption.
