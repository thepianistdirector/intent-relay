# Progress — Intent Relay

Live status ledger of completed, in-flight, and upcoming work.

## Current Milestone

- **Active Phase:** `M0` Contributor-Ready Baseline -> transitioning into `W1` (`v0.1` TypeScript implementation).
- **Tracking Issue:** `#1` (Roadmap Execution Tracker).

## 2026-12-08

- **Owner Alignment Completed:** Lucas confirmed the 12-month north star (TypeScript library/runtime + self-hosted approval console & web UI), primary audience (MCP/tool-calling agent builders and ops/infra teams), `v0.1` release proof (synthetic `inventory -> reservation -> draft order` workflow with binding preview, durable reconciliation, and bounded compensation), and explicit anti-goals. Decisions recorded in `owner-model` (`2026-12-08-intent-relay-intent-relay-north-star-e6b079`, `2026-12-08-intent-relay-intent-relay-audience-18e464`, `2026-12-08-intent-relay-intent-relay-first-release-b92d7e`, `2026-12-08-intent-relay-intent-relay-out-of-scope-d14daa`).
- **License Detection Verified:** Checked `gh api repos/thepianistdirector/intent-relay/license --jq .license.spdx_id` -> already returns `AGPL-3.0` cleanly with the verbatim FSF AGPL-3.0 text; no license modification needed.
- **T1 (In Progress):** Added `AGENTS.md`, updated `ROADMAP.md`, `README.md`, `CONTRIBUTING.md`, initialized `PROGRESS.md` and `BLOCKERS.md`, added `.github/review-models.json`, `scripts/check-repo-hygiene.mjs`, and baseline GitHub Actions CI (`.github/workflows/ci.yml`).

## Next Up

- **T2:** Publish Tanduna contributor quests (`tanduna/quests.json`), quest schema validator in CI, and matching GitHub `quest` / `good first issue` issues.
- **T3–T8:** Implement `v0.1` in TypeScript (`W1` contracts & scenarios -> `W2` synthetic services & preview -> `W3` durable execution, reconciliation & bounded compensation).
