# Contributing to Intent Relay

Thank you for helping build an honest, inspectable execution layer for AI agents.

Today, contribute through a **GitHub Pull Request** on an open issue (start with [IR-Q01, issue #3](https://github.com/thepianistdirector/intent-relay/issues/3)). The quests are also loaded on **[Intent Relay on Tanduna](https://tanduna.com/projects/intent-relay)** as unpublished drafts; once published there, Tanduna becomes a second route. GitHub holds the source code, CI checks, and review history; Tanduna coordinates quests and contributor workflows.

## Finding Something to Work On

1. Start with [IR-Q01](https://github.com/thepianistdirector/intent-relay/issues/3), the only quest whose prerequisite is on `main` today. Before picking any other issue labeled [`quest`](https://github.com/thepianistdirector/intent-relay/issues?q=is%3Aissue+is%3Aopen+label%3Aquest) or [`good first issue`](https://github.com/thepianistdirector/intent-relay/issues?q=is%3Aissue+is%3Aopen+label%3Agood+first+issue), check its `dependsOn` in [tanduna/quests.json](tanduna/quests.json): do not start it until that prerequisite has merged.
2. Review [ROADMAP.md](ROADMAP.md) and [PROGRESS.md](PROGRESS.md) to see the current milestone and active branches.
3. Comment on the issue before starting larger work so contributors do not duplicate effort.

## Development Workflow

1. **Fork and branch from `main`:** Keep each PR scoped to one quest or one vertical slice (target under ~500 changed lines).
2. **Test first:** Add a failing test or reproducible validation check before implementing the change, then make the smallest change that turns it green.
3. **Follow domain invariants:** Read [`.agents/skills/intent-relay-validation/SKILL.md`](.agents/skills/intent-relay-validation/SKILL.md):
   - Declare operation permissions, preconditions, and reversibility class (`reversible`, `compensatable`, or `irreversible`) explicitly.
   - Ensure approvals bind to exact arguments and preconditions and invalidate on any mutation.
   - Distinguish timeout-before-send, ambiguous post-commit timeout (reconcile required), duplicate delivery, and irreversible actions.
   - Never claim an irreversible effect was rolled back.
4. **Verify locally and in CI:**
   - Run the quest's stated test command and repository hygiene checks (`npm ci && npm run typecheck && npm test` and `node scripts/check-repo-hygiene.mjs`).
   - Keep failed or unrun checks visible in your PR summary; never self-report skipped checks as passing.
5. **Open a PR:** Include:
   - What problem or quest the PR addresses (link the issue number or Tanduna quest ID).
   - Exact acceptance command plus observed output before and after your change.
   - Any follow-ups intentionally left out of scope.

## Using Coding Agents

Coding agents are welcome here under the same quality bar as human contributors:

- Read [AGENTS.md](AGENTS.md) and [`.agents/skills/intent-relay-validation/SKILL.md`](.agents/skills/intent-relay-validation/SKILL.md) before making changes.
- Give the agent one narrow quest and verify its tests and diff yourself.
- Accepted, well-tested work matters more than generated volume.

## Security, Privacy, and Licensing

- **No secrets:** Never put credentials, API keys, private customer data, or live production tokens into code, fixtures, logs, or PR descriptions. Connector tests must use synthetic fixtures or isolated sandbox accounts.
- **License:** All contributions are licensed under [GNU AGPL-3.0](LICENSE). Only contribute material you have the right to publish under AGPL-3.0, and document third-party dependency licenses before adding new packages.
- **Governance:** Initial stewardship sits with the repository owner while founding maintainers are established.
