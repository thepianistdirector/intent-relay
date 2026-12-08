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
- **T3 Merged (PR #14, `e1eb8dc`) — `W1-T1`:** Strict TypeScript (Node `^22.12.0 || ^24.0.0 || >=26.0.0`) and Vitest workspace with zero runtime dependencies; declarative operation contracts (`read`/`prepare`/`commit`/`reconcile`/`compensate`, permission scopes, required preconditions, honest reversibility); canonical-JSON SHA-256 approval binding (`createApproval` / `verifyApproval`) that fails closed on any argument, target or precondition change and rejects values the digest cannot cover (non-plain objects, sparse arrays, hidden or symbol keys); 4 supplier-order example contracts; `npm ci && npm run typecheck && npm test` in CI. Reviewed by GPT-6.2 Astra over 4 rounds.
- **Scope stop (owner, ~14:30Z):** One foundational task only. Unmerged follow-on work (`W1-T2` scenario pack, `W2-T1` synthetic services, `W2-T2` change preview, a failing `W3-T1` engine test) is parked on branch `park/v0.1-w1t2-w3t1`; PR #15 closed unmerged.

## Next Up (when the owner resumes building)

- **T4 (`W1-T2`, parked on `park/v0.1-w1t2-w3t1`):** Partial-failure scenario pack (`scenarios/partial-failure-pack.json`) and strict scenario validator.
- **T5–T6 (`W2`):** Synthetic `inventory -> reservation -> draft order` fixture services with controllable fault injection + human-readable change preview & approval verification.
- **T7–T8 (`W3` / `v0.1`):** Disk-backed durable execution & reconciliation loop + bounded compensation paths & runnable CLI showcase.
