# Verify review evidence

The owner records a decision on the pull request. GitHub authenticates the account. The owner must check the original model identities, runtime effort, findings and evidence before attesting to them. A digest identifies a private report. It cannot establish the truth of the report. Keep reports, personal details, credentials and session links out of public records.

## Before an audit

The workflow must already be installed and active on the default branch. A candidate change cannot authorize itself. A new comment from the repository owner starts the consumer. Use the exact first line `/review-bound-v1` followed by a newline and one compact object produced by `JSON.stringify`. The latest owner record must still match the event when the check finishes. Edits and deletions invalidate evidence. Supply a fresh record after any change.

For a launch plan, use mode `PREFLIGHT` and name the proposed reviewers. Wait for the trusted workflow to finish. From a trusted default-branch checkout, run the read-only command below with the actual PR number.

```sh
node scripts/review-bound.mjs preflight <PR-number>
```

Stop on any failure. The command checks the active workflow, owner plan, exact revision, supported model families and successful receipt delivery through the same consumer. The separate `review-bound/preflight` status cannot count as a review. The command never launches reviewers.

## Record format

Use exactly these common fields.

| Field | Value |
| --- | --- |
| `repo`, `pr`, `authorId` | Full repository name, PR number and numeric GitHub PR author ID |
| `target`, `base`, `head`, `mergeBase` | Target branch, current target tip, PR tip and actual common ancestor, with full commit IDs |
| `author` | Exact `model` and `effort` from the execution record. The head commit must have a single matching `Built-by: <model>` line |
| `mode` | `PREFLIGHT`, `APPROVE` or `BUILDER_FIXED` |

Use the trusted model map and exact effort `high` or, for Astra, `xhigh`. The medium Gemini variant is ineligible. Author and reviewers must represent three different families. Never convert generic or historical attribution into a newer ID. Missing evidence blocks the check. Leave past records and quest contracts intact.

* **PREFLIGHT** adds `reviewers`, a pair of objects with `model` and `effort`.
* **APPROVE** adds `reviewers` with those fields plus `head`, `mergeBase`, `verdict` and `evidence` for each. Both independent verdicts must be `APPROVE` for this revision.
* **BUILDER_FIXED** adds `rounds` and `fixes`. This route records corrections after the third round. It grants no reviewer approval.

Each of the three ordered rounds has `round`, `head`, `mergeBase`, `opus` and `astra`. Each report contains `model`, `effort`, `verdict`, `evidence` and `findings` (an array of unique, round-qualified identifiers). Preserve the exact Opus technical verdict (`APPROVE`, `CHANGES`, `NEEDS_EVIDENCE`) and Astra supplementary outcome (`CLEAR`, `FINDINGS`, `UNVERIFIED`). Identify every gap. The consumer checks ancestry, builder attribution and a changed tree after R3.

Provide one fix for every finding. Include `finding`, `reviewed` (its round SHA), `head` (the corrected SHA), `correction`, `command`, `before` and `after`. Each test result needs the actual `exit` code, a short public-safe `output` and `evidence`. Use distinct full lowercase SHA-256 digests of the supporting records. The same regression command must fail before and pass after the correction. The consumer treats commands as text. See [the executable fixtures](../tests/review-bound.test.ts) for the exact structures.

## Integration boundary

Only default-branch code and policy run with status access. The workflow ignores PR descriptions and never checks out candidate code. It verifies both parents of the GitHub test merge and posts `review-bound` on that integration SHA so a changed base cannot inherit a previous result. Check the status description to distinguish approval evidence from correction evidence. Ordinary CI, independent approvals, Gauntlet and any additional project requirements remain separate. An absent status blocks integration.
