# Progress — Intent Relay

Live status ledger of completed, in-flight, and upcoming work.

## Current Milestone

- **Active Phase:** `Q1` / `W1` (`v0.1` TypeScript implementation).
- **Tracking Issue:** `#1` (Roadmap Execution Tracker).

## Supplier handoff drafts

On December 12 UTC, main remained at dbea7266. The following drafts form a separate stack. Review each delta against its parent and recheck the combined candidate before integration. All examples use fictional stores.

| Draft | What to verify |
| --- | --- |
| [#116](https://github.com/thepianistdirector/intent-relay/pull/116) | Reopen the buyer journal. Reconcile H42 and pause for the higher quote. |
| [#117](https://github.com/thepianistdirector/intent-relay/pull/117) | Stop H42 and D42 before submission and after commit. Restart twice and compare provider histories. |
| [#118](https://github.com/thepianistdirector/intent-relay/pull/118) | Select status or terms. Reject a stale price proposal. |
| [#119](https://github.com/thepianistdirector/intent-relay/pull/119) | Ask the local classifier whether to retry. Require a lookup. |
| [#120](https://github.com/thepianistdirector/intent-relay/pull/120) | Run the buyer CLI and review a corrected ceiling before approval. |
| [#121](https://github.com/thepianistdirector/intent-relay/pull/121) | Compare read-only module, Fetch and stdio MCP results. |
| [#122](https://github.com/thepianistdirector/intent-relay/pull/122) | Interrupt both release phases. Reconcile R42 and keep irreversible cut C42 visible. |
| [#123](https://github.com/thepianistdirector/intent-relay/pull/123) | Inspect the offline snapshot and return a proposal without granting authority. |

The targeted crash tests do not cover the complete IR-Q71 matrix. There is no new Tanduna completion or release.

### Try the handoff draft

From a clean main checkout with Node 24, use a free sibling directory. Check that the printed revision matches the draft you want to inspect. The demo simulates the buyer's decisions.

```bash
git fetch --no-tags origin refs/pull/123/head
git worktree add --detach ../relay-handoff FETCH_HEAD
cd ../relay-handoff
git rev-parse HEAD
npm ci
npm run relay -- demo
```

1. **Find H42.** Inventory at WH-AR-1 already holds ten SKU-42 units. The second agent sees an unknown result and recommends a lookup. Resending could reserve twice.
2. **Review the change.** North quotes $14.50 per unit. The total rises from $100 to $145, which exceeds the $120 ceiling by $25. The supplier draft stays paused.
3. **Decide.** Look for `1 hold · 1 draft` after a fresh approval. In the printed folder compare `status/review.html` with `terms/review.html`. Both capture earlier decisions. The first hides prices. The second can propose a ceiling. Neither can grant permission.

[Make the decision yourself](https://github.com/thepianistdirector/intent-relay/blob/c6269c89842b49f4bbbd8dd3d92e011a75ae7ba1/docs/portable-order.md) · [Connect a local client](https://github.com/thepianistdirector/intent-relay/blob/c6269c89842b49f4bbbd8dd3d92e011a75ae7ba1/docs/local-clients.md) · [See the recovery rules](docs/continuity.md)

With Chrome installed, or Chromium at `/usr/bin/chromium` on Linux, run `npm test -- tests/transfer/offline.test.ts` on the handoff branch. The offline test downloads and reimports a proposed limit. Check for zero drafts before approval and one after retry.

**First contribution** · On this branch run `npm test -- tests/transfer/crash.test.ts`. Check the provider counts after the worker dies and restarts twice. Try [one extra failure](docs/continuity.md#review-the-price-change) before proposing a patch. Check [existing work](CONTRIBUTING.md) first.

## 2026-12-11 · Public inventory

[Main at dbea7266](https://github.com/thepianistdirector/intent-relay/commit/dbea7266b3f8e6c21cd9730d344e8c3da0f37c30) passed typecheck and 10 contract tests on Node 24. The public project showed 46 active briefs, zero completed, six available and 49 replaced. [PR #17](https://github.com/thepianistdirector/intent-relay/pull/17) already covers IR-Q01. Check it before starting overlapping work.

The six demo groups follow [the consolidation](https://github.com/thepianistdirector/intent-relay/pull/108). The old T4–T8 descriptions in [the tracker](https://github.com/thepianistdirector/intent-relay/issues/1) cover scenarios (Q53–55), services (Q57–58, Q61–62), previews (Q60, Q63–66), execution (Q59, Q68–74) and recovery (Q75–81). Use current quest IDs for contributions.

### Submitted for review on December 11

| Draft | What to verify |
| --- | --- |
| [IR-Q60 · #110](https://github.com/thepianistdirector/intent-relay/pull/110) | A changed destination blocks the plan. |
| [IR-Q57 · #111](https://github.com/thepianistdirector/intent-relay/pull/111) | Duplicate delivery leaves one hold. |
| [IR-Q59 · #112](https://github.com/thepianistdirector/intent-relay/pull/112) | A short write leaves the published log intact. |
| [Local rehearsal · #113](https://github.com/thepianistdirector/intent-relay/pull/113) | Combines those three drafts. Reconcile a lost reply and undo in reverse. |
| [IR-Q53 · #114](https://github.com/thepianistdirector/intent-relay/pull/114) | Reject blind retries and fictional rollback. |
| [IR-Q56 · #115](https://github.com/thepianistdirector/intent-relay/pull/115) | Identify wildcard permissions and suggest a narrower grant. |

These drafts carry no Tanduna completion. Check current review and merge status before depending on them.

## 2026-12-08

- **Owner Alignment & Ambition Directives Recorded:** Recorded Lucas's interview answers and follow-up directives in `owner-model` (`2026-12-08-intent-relay-intent-relay-north-star-e6b079`, `2026-12-08-intent-relay-intent-relay-audience-18e464`, `2026-12-08-intent-relay-intent-relay-first-release-b92d7e`, `2026-12-08-intent-relay-intent-relay-out-of-scope-d14daa`, `2026-12-08-intent-relay-intent-relay-ambition-104ec6`, `2026-12-08-intent-relay-instabox-ci-github-app-b70e16`).
- **License Detection Verified:** `gh api repos/thepianistdirector/intent-relay/license --jq .license.spdx_id` returns `AGPL-3.0` cleanly with the verbatim FSF AGPL-3.0 text.
- **T1 Merged (PR #2, `98f79c1`):** Established contributor-ready governance, roadmap, README, CONTRIBUTING, PROGRESS, BLOCKERS, `.github/review-models.json`, and baseline CI (`scripts/check-repo-hygiene.mjs`).
- **T2 Merged (PR #13, `9b44ea7`):** Upgraded `ROADMAP.md`, `README.md`, and `AGENTS.md` to the full 12-month Q1–Q4 ambitious vision; published 10 scoped contributor quests in `tanduna/quests.json` synced with GitHub issues `#3`–`#12`; enabled public-repo GitHub Actions CI on `ubuntu-latest`.
- **T3 Merged (PR #14, `e1eb8dc`) — `W1-T1`:** Strict TypeScript (Node `^22.12.0 || ^24.0.0 || >=26.0.0`) and Vitest workspace with zero runtime dependencies; declarative operation contracts (`read`/`prepare`/`commit`/`reconcile`/`compensate`, permission scopes, required preconditions, honest reversibility); canonical-JSON SHA-256 approval binding (`createApproval` / `verifyApproval`) that fails closed on any argument, target or precondition change and rejects values the digest cannot cover (non-plain objects, sparse arrays, hidden or symbol keys); 4 supplier-order example contracts; `npm ci && npm run typecheck && npm test` in CI. Reviewed by GPT-6.2 Astra over 4 rounds.
- **Scope stop (owner, ~14:30Z):** One foundational task only. Unmerged follow-on work (`W1-T2` scenario pack, `W2-T1` synthetic services, `W2-T2` change preview, a failing `W3-T1` engine test) is parked on branch `park/v0.1-w1t2-w3t1`; PR #15 closed unmerged.

- **Quality re-plan (owner via root, 2026-12-09):** Merged 49 small quests into 24 substantial ones and added 21 new quests (IR-Q53–IR-Q97, issues #63–#107); one Tanduna plan with six two-week waves replaces the earlier three, and each replaced quest is superseded on Tanduna and closed on GitHub. IR-Q01 stays as published.
- **Depth pass (owner, 2026-12-08 ~16:25Z):** Rewrote README and ROADMAP for newcomers (3 months, 12 months, 3 and 5 years); planned the next three months as 7 waves and 46 quests (IR-Q02–IR-Q07, IR-Q09, IR-Q11–IR-Q49) with GitHub issues #4–#9, #11, #19–#57 and Tanduna tasks; added Codex-made illustrations under `docs/assets/`.

## Next Up

- Contributors work the six published two-week waves in order (see [ROADMAP.md](ROADMAP.md)); Wave 1 starts with IR-Q53, IR-Q56, IR-Q57, IR-Q59 and IR-Q60.
