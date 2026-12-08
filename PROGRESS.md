# Progress — Intent Relay

Live status ledger of completed, in-flight, and upcoming work.

## Current Milestone

- **Active Phase:** `M0` Contributor-Ready Baseline -> `Q1` / `W1` (`v0.1` TypeScript implementation).
- **Tracking Issue:** `#1` (Roadmap Execution Tracker).

## 2026-12-08

- **Owner Alignment & Ambition Directives Recorded:** Recorded Lucas's interview answers and follow-up directives in `owner-model` (`2026-12-08-intent-relay-intent-relay-north-star-e6b079`, `2026-12-08-intent-relay-intent-relay-audience-18e464`, `2026-12-08-intent-relay-intent-relay-first-release-b92d7e`, `2026-12-08-intent-relay-intent-relay-out-of-scope-d14daa`, `2026-12-08-intent-relay-intent-relay-ambition-104ec6`, `2026-12-08-intent-relay-instabox-ci-github-app-b70e16`).
- **License Detection Verified:** `gh api repos/thepianistdirector/intent-relay/license --jq .license.spdx_id` returns `AGPL-3.0` cleanly with the verbatim FSF AGPL-3.0 text.
- **T1 Merged (PR #2, `98f79c1`):** Established contributor-ready governance, roadmap, README, CONTRIBUTING, PROGRESS, BLOCKERS, `.github/review-models.json`, and baseline CI (`scripts/check-repo-hygiene.mjs`).
- **T2 (In Progress):** Upgraded `ROADMAP.md`, `README.md`, and `AGENTS.md` to the full 12-month Q1–Q4 ambitious vision; published 10 scoped contributor quests in `tanduna/quests.json` synced with GitHub issues `#3`–`#12` (labeled `quest`, plus `good first issue` on `#3`, `#4`, `#6`, `#12`); added `scripts/validate-quests.mjs` with self-test; configured public-repo GitHub Actions CI on `ubuntu-latest` per owner directive and cleared the InstaBox CI blocker from `BLOCKERS.md`.

## Next Up

- **T3–T8 (`v0.1` / Q1):** Implement TypeScript workspace, `W1` operation/approval contracts & partial-failure scenario pack, `W2` synthetic supplier-order services & binding change preview, and `W3` durable execution, reconciliation & bounded compensation.
