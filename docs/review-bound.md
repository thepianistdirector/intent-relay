# Verify review evidence before integration

The repository owner verifies the original reports, actual authorship, effort and results privately. A digest identifies a record. GitHub can verify the account and revision, but cannot prove the contents of a private report. Keep reports, personal details, session links and credentials out of comments.

## Before spending a review round

1. Work from a trusted checkout of the deployed default branch. A draft cannot install its own reader. Stop if the reader is absent.
2. Check the PR description for one exact `Built-by: <model>` and one `Built-by-effort: <effort>` line. The head commit must have the same single builder marker. Any commit effort marker must agree. Use `gpt-6.3-astra` at `high` or `xhigh`. Opus and eligible Neon IDs use `high`. Preserve old identities literally. Generic attribution, aliases and the medium Neon variant cannot establish eligibility.
3. The owner records a plan using the common fields below plus `kind` = `preflight`, `verdict` = `PREFLIGHT` and `reviewers` = an ordered pair of exact `model@effort` strings. Wait for the owner comment run. The single gate must remain blocked with a failure describing that exact preflight receipt. A plan grants no approval.
4. Run the read-only command with the real PR number and actual roles. This example uses a fictional PR number.

```sh
node .github/review-preflight.cjs 41 gpt-6.3-astra@high claude-opus-5-5@high gemini-4-neon@high
```

The command uses existing GitHub CLI access and GET requests. It checks the deployed files, active workflow, owner access, latest plan, independent families, open PR, integration parents, current status producer and matching owner-triggered run. Stop on failure or a changed revision. A later CI notification may repeat the same blocked receipt. The command follows only consecutive matching statuses from the deployed reader back to the original owner run. An intervening block, missing original or unverified run stops the check. It never starts a review. For an unmarked non-owner contribution use `external` as the author and omit author effort. Only ordinary review is available to external contributors.

## Owner comments

Start a PR conversation comment with `<!-- review-bound v1 -->` followed by one fenced `json` object. Use JSON.stringify with optional indentation. Use original account comments only. Keep the record immutable. Write objections as new records with the actual reviewer and verdict. Edits, deletions, duplicate keys, malformed records or missing evidence can block verification. Never remove objections.

The reader checks original comment IDs against this workflow's GitHub run history. A removed comment may no longer reveal whether it contained evidence. For that reason, editing or deleting an owner comment on the PR invalidates earlier records on that PR, including when a later CI notification rechecks them. Add a new comment instead. Only fresh independent records can qualify after a withdrawal. Missing original run history blocks verification.

| Common fields | Required value |
| --- | --- |
| `repo`, `pull_number`, `author_id` | Full repository name, numeric PR number and numeric PR author ID |
| `target`, `target_sha` | Branch name and live target tip, even for a stack |
| `head_sha`, `base_sha` | Reviewed head and its merge base with the live target, both full Git commit IDs |
| `pr_body_sha256` | Lowercase SHA-256 of the trimmed UTF-8 description for that revision |
| `author_model`, `author_effort` | Verified author declaration |
| `round`, `verdict` | Integer 1 through 3 and actual outcome |

An ordinary review adds `reviewer_model`, `effort`, `review_id` (distinct full lowercase SHA-256 of the receipt) and `findings` (an empty array for approval). Two current `APPROVE` records must represent separate families outside the author's family. A later objection withdraws that family's vote. A new plan starts a fresh check. PR text never supplies votes.

## Pinned historical evidence

The repository [archive](../.github/grouped-reviews.json) is separate from the [model registry](../.github/review-models.json). Its exact candidates, reviewed parents, bases, outcomes, per-round report hashes, evidence and quota digests restrict the historical Neon interruption. An empty archive grants nothing. The policy PR is excluded. Never infer an outage from a missing reviewer or recast a historical identity.

Use separate original owner records for Opus technical evidence and Astra supplementary evidence in that order. Set each `review_id` to its corresponding source digest. The final owner record uses the common fields for the current revision, round 3, `mode` = `neon-quota-outage`, `evidence_sha256` and `quota_evidence_sha256`. Omit reviewer fields. Supply full digests. An intervening or later withdrawal invalidates the sequence.

* **Unchanged candidate.** Opus must have approved the pinned head and Astra must have reported `CLEAR`. Both records need the same current body digest and `evidence_sha256`, with empty findings. Use `kind` = `grouped_review`, `verdict` = `RECORDED` and numeric comment IDs `technical` and `supplementary`. The supplemental result never votes.
* **Corrected candidate.** Use `kind` = `builder_correction`, `verdict` = `BUILDER_FIXED`, `reviewed_parent`, `checks`, `check_run_id`, `rounds` and `fixes`. Despite its field name, `check_run_id` is the Actions workflow run ID. The active repository CI workflow must have completed successfully for this PR and corrected head in the same repository. The same run entry must identify the current target branch and its live tip. A matching merge base alone is insufficient. The commit must have exactly one parent, the pinned reviewed revision, with a different tree.

Each of the three ordered rounds contains `round`, `head_sha`, `base_sha`, `technical` and `supplementary`. The last two are IDs of actual owner comments on this PR. Both records in each round must agree on the historical description digest. Preserve Opus outcomes (`CHANGES`, `NEEDS_EVIDENCE`, `APPROVE`) and Astra outcomes (`FINDINGS`, `CLEAR`). Unverified results block this path. The final technical result must be `APPROVE` on the reviewed parent. Use unique round-qualified finding IDs.

Supply exactly one fix for every finding across all six records. Include `id`, `finding`, `reviewed` (that finding's commit), `head` (the corrected commit), `correction`, `test` (the same regression command), distinct `before` and `after` observations, positive `before_exit`, zero `after_exit` and distinct full `before_sha256` and `after_sha256` evidence digests. Commands remain text. A correction alone supplies no approval.

## Trusted execution

The [reader](../.github/review-bound.cjs) adapts [Build Commons at 83ac4e3](https://github.com/thepianistdirector/build-commons/tree/83ac4e327a241276479d77bacda5b25272d54f85/.github). The default branch handles PR conversation events and completed CI or metadata notifications. The PR edit notification has no permissions or checkout. The reader loads only its own trusted revision and reads live GitHub data. It never executes candidate code or consumes artifacts.

Intent Relay retains its integration binding. The only write is a single definitive `review-bound` status on the verified test merge of the live target and head. A missing or stale result blocks integration. The old `/review-bound-v1` packet CLI is retired. Historical fixture tests remain offline. Independent approvals, CI, Gauntlet and repository protections still apply.

Run `npm test -- tests/grouped-reviews.test.ts tests/review-preflight.test.ts tests/review-bound.test.ts` to exercise both evidence paths and the launch check with in-memory GitHub fixtures.
