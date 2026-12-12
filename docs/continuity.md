# Who can finish an interrupted order?

A buyer sets a $12 unit limit. The first assistant loses a supplier reply. A replacement assistant has no access to the buyer's account. Give it a small, inspectable record of the incident. It can explain the next decision without impersonating anyone.

Use the [draft checkout](../PROGRESS.md#try-the-handoff-draft) on Node 24. [PR #113](https://github.com/thepianistdirector/intent-relay/pull/113) rehearses plan changes and reverse compensation in memory. [PR #123](https://github.com/thepianistdirector/intent-relay/pull/123) tests a separate durable fixture built from main. Neither branch ships in main. Unifying their plan and runner contracts still requires integration review.

## Read the evidence

| What the successor sees | What the buyer can do | What must stay stopped |
| --- | --- | --- |
| H42 missing after a timeout | Query the inventory fixture by order. Escalate an unavailable or conflicting record. | A second reservation and the supplier draft |
| H42 confirmed, North now asks $145 | Reject, set a different ceiling or review the proposed $25 increase. | D42 until fresh approval covers the price |
| A copy from an older revision | Export a new copy and explain the changed fields. | Applying the outdated proposal |
| Cut C42 accepted and release requested | Keep the incident open until receipt R42 confirms release. | Claiming the hold has been released or the cut undone |
| R42 received | Record the residual cost and assign a person to handle the dispute. | Any automatic reversal of C42 |

A buyer may decline by leaving the hold open. That still ties up inventory. The workshop drill demonstrates a separate release path with a simulated receipt. The lab has no payment, delivery, general dispute workflow or universal rollback.

## Review the price change

Follow the [manual exercise](https://github.com/thepianistdirector/intent-relay/blob/c6269c89842b49f4bbbd8dd3d92e011a75ae7ba1/docs/portable-order.md) through the creation of `reply.json`. Before accepting it, change the ceiling in the original buyer directory.

```bash
node dist/terminal/src/transfer/cli.js limit buyer 1300
node dist/terminal/src/transfer/cli.js diff buyer reply.json
```

The diff must fail as stale. Run `node dist/terminal/src/transfer/cli.js audit buyer` and compare the journal with the independent fixture counts. Expect `Provider records · 1 hold · 0 draft`. The journal alone cannot prove how many effects the providers applied. Now propose a test that changes the ceiling back to 1200 and reuses the old reply. Matching amounts alone should never revive an expired decision. Compare with [the packet tests](https://github.com/thepianistdirector/intent-relay/blob/c6269c89842b49f4bbbd8dd3d92e011a75ae7ba1/tests/transfer/packet.test.ts).

## One decision across clients

The terminal and [callable operations](https://github.com/thepianistdirector/intent-relay/blob/c6269c89842b49f4bbbd8dd3d92e011a75ae7ba1/docs/local-clients.md) use the same order rules. Status, preview, recovery, export and questions are available through a local module, an in-process Fetch handler and stdio MCP. Hosts choose whether to disclose terms. The API has no listener. Protocol tests do not establish compatibility with any particular desktop client. Changes and approvals stay local to the buyer.

The offline model classifies short English questions about receipts, retries, prices and recovery. The order rules and integer amounts determine the advice. Inspect the evidence even when the explanation sounds confident. A future model must show which record supports a recommendation, admit missing information and let a reviewer correct it. Measure dangerous suggestions and unnecessary stops separately.

Share only the files needed for the decision. Status hides the supplier and amounts but can reveal that a price decision is pending. Terms reveal both. Use Markdown or JSON for an untrusted copy. Open active HTML only from a trusted source. Keep the original stores, credentials and authorization local. A digest catches stale changes in the trusted workspace. It does not attest a person's identity or establish that a copied receipt is genuine.

## What a release would have to prove

Repeat the exercise on independent implementations with their own fictional provider histories. Interrupt every boundary, race two workers, remove a receipt and change one policy mid-run. Check that both clients agree on the allowed next step, record the person responsible for each unresolved item and compare provider counts with the journal. Publish failures alongside successful drills. The [crash tests](https://github.com/thepianistdirector/intent-relay/blob/c6269c89842b49f4bbbd8dd3d92e011a75ae7ba1/tests/transfer/crash.test.ts) stop H42 and D42 workers before submission and after provider commit. Confirmed absence requires fresh approval. A lost receipt calls for a lookup. Two more tests stop the release worker after the provider records a request or a release. Reopen twice and expect one recovery entry. These six cases cover only part of IR-Q71.
