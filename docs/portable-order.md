# A second assistant takes over

Use Node 24 in this draft. The examples use fictional stores, a synthetic buyer and a small offline English classifier. No account or inference service is required. Run the scripted example from the repository root.

```bash
npm ci
npm run relay -- demo
```

The buyer's initial ceiling is $120 for ten units. A lost reply leaves H42 uncertain. The successor asks for a lookup. A $145 quote then requires the buyer to review an extra $25. The script simulates that decision and reports one hold and one draft. No purchase, charge or email occurs.

## Make the decision yourself

The demo command also builds the terminal. In a fresh directory name, create an order and review the exact scope.

```bash
node dist/terminal/src/transfer/cli.js init buyer
```

For the commands below, replace `REVIEW_DIGEST` or `CHANGE_DIGEST` with the entire displayed value including `sha256:`. Never sign off on an unfamiliar change. Run each command separately.

```bash
node dist/terminal/src/transfer/cli.js approve buyer REVIEW_DIGEST
node dist/terminal/src/transfer/cli.js step buyer lost
node dist/terminal/src/transfer/cli.js quote buyer 1450
node dist/terminal/src/transfer/cli.js export buyer first-copy status
node dist/terminal/src/transfer/cli.js ask-file first-copy "Should I send the hold again?"
```

The copy omits prices and destination. The assistant should warn against resending. In the buyer workspace, check the provider once. Share terms only with a reviewer allowed to see them.

```bash
node dist/terminal/src/transfer/cli.js step buyer
node dist/terminal/src/transfer/cli.js export buyer price-review terms
```

### Review without installing anything

For a trusted local export, open `price-review/review.html` in a browser. A reviewer needs only this file. Check H42, the supplier and the difference between the $12 ceiling and the new $14.50 unit price. Try $13.25 to see why the draft stays paused. Enter $14.50 to cover the quote, download the proposal and save it separately as `reply.json`. This page works offline and can never approve an order. The status-only page in `first-copy` hides the terms and offers no editor.

If local HTML is blocked or its origin is uncertain, use a text viewer for `handoff.md` or `handoff.json`. A reviewer can change only the integer `limit` in a copy of `proposal.json` in US cents.

### Ask a second agent

For a local explanation and suggested limit, give the second agent the selected export folder. In a separate checkout with dependencies installed, build with `npm run relay -- --help`. Run these commands beside the copy.

```bash
node dist/terminal/src/transfer/cli.js ask-file price-review "What does the new price cost?"
node dist/terminal/src/transfer/cli.js suggest price-review reply.json
```

Return only `reply.json`. Keep all database files in the original trusted directory. The buyer now has three choices.

- **Decline** by leaving the proposal unapplied. The hold remains confirmed and there is no draft.
- **Correct** with `node dist/terminal/src/transfer/cli.js limit buyer 1300`. The old reply must now fail as stale. Export to a new directory to start another review.
- **Accept the revised ceiling** by inspecting the diff and entering its digest. This leaves the order unapproved until the next explicit decision.

```bash
node dist/terminal/src/transfer/cli.js diff buyer reply.json
node dist/terminal/src/transfer/cli.js accept buyer reply.json CHANGE_DIGEST
node dist/terminal/src/transfer/cli.js approve buyer REVIEW_DIGEST
node dist/terminal/src/transfer/cli.js step buyer
node dist/terminal/src/transfer/cli.js audit buyer
```

Only use local directories you control. The files do not authenticate people or grant rights. Treat copies as advice that may be stale. The classifier chooses explanations for short questions. It has no provider access. The receipt checks determine which action can proceed. An unavailable lookup pauses the order for an operator. This lab does not implement a production agent gateway or a general transaction protocol.

## When cancellation only fixes part of the problem

Run this as a separate exercise with a new order. The workshop event is fixed fictional evidence of an earlier commitment. No command starts a manufacturing job. Review each digest before using it.

```bash
node dist/terminal/src/transfer/cli.js init workshop
node dist/terminal/src/transfer/cli.js approve workshop REVIEW_DIGEST
node dist/terminal/src/transfer/cli.js step workshop
node dist/terminal/src/transfer/cli.js cut workshop
node dist/terminal/src/transfer/cli.js approve-release workshop CUT_REVIEW_DIGEST
node dist/terminal/src/transfer/cli.js request-release workshop CUT_REVIEW_DIGEST
node dist/terminal/src/transfer/cli.js export workshop pending-review status
node dist/terminal/src/transfer/cli.js ask-file pending-review "Was the order undone?"
```

The original order approval cannot release inventory. Review the cut and separately approve the irreversible request for ten minutes. After an interruption reopen the workspace to reconcile R42 before deciding what remains. A buyer who already has the order open must wait for that check before exporting another copy.

If the inventory fixture reports release activity outside the order, stop. Ask an operator to check R42. An outside release alone provides no evidence of a workshop cut. The read-only clients show the last journal snapshot. Only a buyer reopening the workspace compares it with the inventory fixture.

The workshop has already accepted cut C42. The missing supplier has yet to confirm the release of H42. Keep the draft stopped. To simulate an independent receipt from the inventory fixture, run the next two commands.

```bash
node dist/terminal/src/transfer/cli.js release-receipt workshop
node dist/terminal/src/transfer/cli.js audit workshop
```

R42 confirms the release of the hold only. C42 still needs a human decision about cost and appeal. The audit retains the original reservation and both recovery events.

## Verify the offline round trip

Run `npm test -- tests/transfer/offline.test.ts` with Chrome installed, or Chromium at `/usr/bin/chromium` on Linux. The test uses the installed browser through the development package `playwright-core` (Apache-2.0). It requires no browser download or account. The same test runs in the ordinary CI suite.

The browser reads the exported HTML into an offline page in memory. It checks the withheld fields, downloads a proposal and passes the saved JSON back to the buyer. Expect zero external requests and no draft until fresh approval. After retry, the provider histories must contain one hold and one draft. This test does not check whether a managed browser permits opening local files directly.
