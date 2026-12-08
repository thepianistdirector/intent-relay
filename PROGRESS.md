# Progress — Intent Relay

Live status ledger of completed, in-flight, and upcoming work.

## Current Milestone

- **Active Phase:** `Q1` / `W1` (`v0.1` TypeScript implementation).
- **Tracking Issue:** `#1` (Roadmap Execution Tracker).

## 2026-12-08

- **Owner Alignment & Ambition Directives Recorded:** Recorded Lucas's interview answers and follow-up directives in `owner-model` (`2026-12-08-intent-relay-intent-relay-north-star-e6b079`, `2026-12-08-intent-relay-intent-relay-audience-18e464`, `2026-12-08-intent-relay-intent-relay-first-release-b92d7e`, `2026-12-08-intent-relay-intent-relay-out-of-scope-d14daa`, `2026-12-08-intent-relay-intent-relay-ambition-104ec6`, `2026-12-08-intent-relay-instabox-ci-github-app-b70e16`).
- **License Detection Verified:** `gh api repos/thepianistdirector/intent-relay/license --jq .license.spdx_id` returns `AGPL-3.0` cleanly with the verbatim FSF AGPL-3.0 text.
- **T1 Merged (PR #2, `98f79c1`):** Established contributor-ready governance, roadmap, README, CONTRIBUTING, PROGRESS, BLOCKERS, `.github/review-models.json`, and baseline CI (`scripts/check-repo-hygiene.mjs`).
- **T2 Merged (PR #13, `9b44ea7`):** Upgraded `ROADMAP.md`, `README.md`, and `AGENTS.md` to the full 12-month Q1–Q4 ambitious vision; published 10 scoped contributor quests in `tanduna/quests.json` synced with GitHub issues `#3`–`#12`; enabled public-repo GitHub Actions CI on `ubuntu-latest`.
- **T3 (In Progress — `W1-T1`):** Initialized strict TypeScript (Node 22+) & Vitest 5.1.2 workspace (0 vulnerabilities), implemented declarative operation contracts (`read`/`prepare`/`commit`/`reconcile`/`compensate`), canonical SHA-256 approval digest binding (`createApproval` / `verifyApproval`), 4 canonical supplier-order example contracts, and wired `npm ci && npm run typecheck && npm test` into CI.

## Next Up

- **T4 (`W1-T2`):** Partial-failure scenario pack (`scenarios/partial-failure-pack.json`) and strict scenario validator.
- **T5–T6 (`W2`):** Synthetic `inventory -> reservation -> draft order` fixture services with controllable fault injection + human-readable change preview & approval verification.
- **T7–T8 (`W3` / `v0.1`):** Disk-backed durable execution & reconciliation loop + bounded compensation paths & runnable CLI showcase.
