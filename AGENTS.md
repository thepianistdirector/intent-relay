# AGENTS.md — Intent Relay

Working contract for AI agents and maintainers working in `thepianistdirector/intent-relay`.

## Project Direction (Owner Decisions)

Recorded by Lucas on 2026-12-08 via `owner-model`:

- **12-Month North Star** (`owner: 2026-12-08-intent-relay-intent-relay-north-star-e6b079`): Combine an open-source TypeScript library and runtime (declarative effect contracts in JSON Schema/TypeScript, binding change previews and approvals, durable execution with reconciliation, and an MCP/HTTP connector conformance kit) with a self-hosted service and web UI (human approval console, multi-tenant auditability, and incident/recovery management).
- **First Users & Contributors** (`owner: 2026-12-08-intent-relay-intent-relay-audience-18e464`): Developers and ops/infra teams deploying MCP or tool-calling agents across multi-application workflows. Contributors bring connector effect contracts, partial-failure fixtures, and compensation recipes.
- **First Release (v0.1) Proof** (`owner: 2026-12-08-intent-relay-intent-relay-first-release-b92d7e`): An end-to-end synthetic workflow (`inventory -> reservation -> draft order`) in TypeScript proving declarative contracts, human-readable previews that invalidate approvals when arguments change, durable execution with reconciliation on ambiguous timeouts, and bounded compensation.
- **Anti-Goals / Boundaries** (`owner: 2026-12-08-intent-relay-intent-relay-out-of-scope-d14daa`): Never promise universal automatic rollback, fake exactly-once execution across external systems, shared credential pooling, or default automatic writes to production systems. The door stays open to a self-hosted web UI and our own orchestrator as adoption grows.

## Stack & Conventions

- **Runtime & Language:** TypeScript (strict mode) on Node.js 22+, tested with Vitest.
- **License:** GNU AGPL-3.0 (`LICENSE`). Do not alter license text. Every third-party dependency must be AGPL-3.0 compatible and vetted before adoption.
- **Language:** Code, docs, issues, PRs, and commit messages in English.
- **Domain Invariants:** Follow [.agents/skills/intent-relay-validation/SKILL.md](.agents/skills/intent-relay-validation/SKILL.md):
  1. Every operation declares intended effect, preconditions, permission scope, and reversibility class (`reversible`, `compensatable`, or `irreversible`).
  2. Approvals bind cryptographically to exact arguments and preconditions; any mutation invalidates the prior approval.
  3. External timeouts after send are treated as `ambiguous` until reconciled; never infer exactly-once from a local request ID.
  4. Never mark an `irreversible` action as rolled back; surface human recovery steps instead.

## Workflow & Quality Gates

- **Director Role Exception (2026-12-08):** Gemini 4 Neon (`gemini-4-neon`) serves as project director and builds PRs directly, test-first, one task per branch/worktree/PR.
- **Cross-Family Review:** Every PR is reviewed independently by Opus 5.5 (`claudeAgent`, effort `high`) and GPT-6.2 Astra (`codexStudio`, reasoningEffort `medium`) against the exact PR head SHA. Merge only when both `APPROVE` the current head and CI is green.
- **Attribution:** Commits end with `Co-Authored-By: Gemini 4 Neon <noreply@google.com>`; PR descriptions include `Built-by: gemini-4-neon` plus the proof note (acceptance command, before/after output, tests kept).
- **Heavy Commands:** Run builds, test suites, and heavy checks in GitHub Actions CI or on the `t3-lab` InstaBox box, never on the local Mac (`owner: 2026-12-07-global-heavy-commands-off-mac-291c70`).
- **Hard Guardrails:** No spend, no purchases, no paid APIs, no public posts without Lucas's explicit approval. Never commit secrets, tokens, or private paths. Never force-push `main`.
- **State Files:** Track roadmap progress in [PROGRESS.md](PROGRESS.md), open owner-only decisions in [BLOCKERS.md](BLOCKERS.md), and active execution contracts in GitHub issue `#1`.
