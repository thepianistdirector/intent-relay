# AGENTS.md — Intent Relay

Working contract for AI agents and maintainers working in `thepianistdirector/intent-relay`.

## Project Direction (Owner Decisions)

Recorded by Lucas on 2026-12-08 via `owner-model`:

- **12-Month North Star** (`owner: 2026-12-08-intent-relay-intent-relay-north-star-e6b079`, `2026-12-08-intent-relay-intent-relay-ambition-104ec6`): Become the open-source transaction, human-approval, and honest-recovery plane for AI agents working across external applications — combining a TypeScript SDK and fail-closed MCP/HTTP relay proxy (declarative effect contracts, binding change previews, durable execution with reconciliation, bounded compensation, connector conformance kit) with a self-hosted web approval console, multi-tenant policy isolation, and an Open Recovery Commons connector catalog.
- **First Users & Contributors** (`owner: 2026-12-08-intent-relay-intent-relay-audience-18e464`): Developers and ops/infra teams deploying MCP or tool-calling agents across multi-application workflows. Contributors supply connector effect contracts, partial-failure fixtures, conformance traps, compensation recipes, and approval console modules.
- **First Release (`v0.1`) Proof** (`owner: 2026-12-08-intent-relay-intent-relay-first-release-b92d7e`): An end-to-end synthetic workflow (`inventory -> reservation -> draft order`) in TypeScript proving declarative contracts, human-readable previews that invalidate approvals when arguments change, durable execution with reconciliation on ambiguous timeouts, and bounded compensation.
- **Anti-Goals / Boundaries** (`owner: 2026-12-08-intent-relay-intent-relay-out-of-scope-d14daa`): Never promise universal automatic rollback, fake exactly-once execution across external systems, shared credential pooling, or default automatic writes to production systems. Keep the architecture open to a self-hosted web UI and dedicated durable orchestrator.

## Stack & Conventions

- **Runtime & Language:** TypeScript (strict mode) on Node.js `^22.12.0 || ^24.0.0 || >=26.0.0`, tested with Vitest.
- **License:** GNU AGPL-3.0 (`LICENSE`). Do not alter license text. Every third-party dependency must be AGPL-3.0 compatible and vetted before adoption.
- **Language:** Code, docs, issues, PRs, and commit messages in English.
- **Domain Invariants:** Follow [.agents/skills/intent-relay-validation/SKILL.md](.agents/skills/intent-relay-validation/SKILL.md):
  1. Every operation declares intended effect, preconditions, permission scope, and reversibility class (`reversible`, `compensatable`, or `irreversible`).
  2. Approvals bind cryptographically to exact arguments and preconditions; any mutation invalidates the prior approval.
  3. External timeouts after send are treated as `ambiguous` until reconciled; never infer exactly-once from a local request ID.
  4. Never mark an `irreversible` action as rolled back; surface human recovery steps instead.

## Workflow & Quality Gates

- **Current OpenAI work:** Use the exact model ID `gpt-6.3-astra` at high effort or higher. Preserve original model IDs and effort in historical records and published quest revisions. The family map cannot attest runtime effort or confer approval.
- **Before launching an audit** run `node .github/review-preflight.cjs <PR-number> <author@effort> <reviewer@effort> <reviewer@effort>` from the trusted default branch. Stop unless its active consumer has accepted an [owner plan](docs/review-bound.md) for this exact revision, supported models and receipt path. Correction evidence never counts as a reviewer approval.
- **Author & Review Independence:** Build test-first in one branch/worktree/PR per vertical slice. Every PR is reviewed independently by two cross-family reviewers listed in `.github/review-models.json` against the exact PR head SHA. Merge only when both reviewers `APPROVE` the current head and CI is green.
- **Authorship Attribution:** Every contributor or agent records its own actual authorship. When an agent authors a PR, include `Built-by: <executed-model-id>` plus the proof note (acceptance command, before/after output, tests kept), and add a `Co-Authored-By:` trailer only for the agent that actually authored the commit.
- **CI & Heavy Commands:** Because `intent-relay` is a public repository, GitHub Actions CI runs on GitHub's free hosted runners (`runs-on: ubuntu-latest`), not InstaBox (`owner: 2026-12-08-intent-relay-instabox-ci-github-app-b70e16`). Heavy builds and test suites run in GitHub Actions CI or on a remote Linux box, never on the local Mac (`owner: 2026-12-07-global-heavy-commands-off-mac-291c70`).
- **Hard Guardrails:** No spend, no purchases, no paid APIs, no public posts without Lucas's explicit approval. Never commit secrets, tokens, or private local paths. Never force-push `main`.
- **State Files:** Track roadmap progress in [PROGRESS.md](PROGRESS.md), open owner-only decisions in [BLOCKERS.md](BLOCKERS.md), contributor quests in [tanduna/quests.json](tanduna/quests.json), and active execution contracts in GitHub issue `#1`.
