# Intent Relay

**Your agent reserved ten parts. The reply went missing. Now a second agent sees a higher price. Should it order again?**

Stop and check the receipt. Intent Relay helps developers and operations teams review exactly what an agent may change and hand unfinished work to another reviewer. The buyer keeps control of the budget.

**On main** · [Test a changed approval](#try-the-approval-check) with a TypeScript library. **In draft [#123](https://github.com/thepianistdirector/intent-relay/pull/123)** · Recover a fictional order, inspect a $25 overrun offline and return a correction. No supplier account, model subscription or MCP server needed.

## Try the handoff draft

Use Node 24 in a new directory. This checkout includes the eight [linked drafts](PROGRESS.md#supplier-handoff-drafts). The demo simulates the buyer's decisions.

```bash
git clone --single-branch --branch round4/offline-review https://github.com/thepianistdirector/intent-relay.git relay-handoff
cd relay-handoff
npm ci
npm run relay -- demo
```

1. **Find H42.** Inventory at WH-AR-1 already holds ten SKU-42 units. The second agent sees an unknown result and recommends a lookup. Resending could reserve twice.
2. **Review the change.** North quotes $14.50 per unit. The total rises from $100 to $145, which exceeds the $120 ceiling by $25. The supplier draft stays paused.
3. **Decide.** Look for `1 hold · 1 draft` after a fresh approval. In the printed folder compare `status/review.html` with `terms/review.html`. Both capture earlier decisions. The first hides prices. The second can propose a ceiling. Neither can grant permission.

[Make the decision yourself](https://github.com/thepianistdirector/intent-relay/blob/04f2b84226fbc01eea44d829527ed19496a5e65b/docs/portable-order.md) · [Connect a local client](https://github.com/thepianistdirector/intent-relay/blob/04f2b84226fbc01eea44d829527ed19496a5e65b/docs/local-clients.md) · [See the recovery rules](docs/continuity.md)

**First contribution** · On this branch run `npm test -- tests/transfer/crash.test.ts`. Check the provider counts after the worker dies and restarts twice. Try [one extra failure](docs/continuity.md#review-the-price-change) before proposing a patch. Check [existing work](CONTRIBUTING.md) first.

## Try the approval check

Use Node 22.12+ on the 22 line, Node 24, or Node 26+. The tests use synthetic data. No account, supplier connection or API key is needed.

```bash
git clone --branch main https://github.com/thepianistdirector/intent-relay.git
cd intent-relay
npm ci
npm run typecheck
npm test -- tests/contracts.test.ts --reporter=verbose
```

Look for **validates a bound approval**. The original request passes. The test changes 10 to 11, SKU-42 to SKU-99 and stock version v7 to v8 separately. Each edit returns `digest_mismatch`. [Read the test](tests/contracts.test.ts) or [try one edit yourself](docs/reservation.md).

## One request, three decisions

> Hold ten units of SKU-42 at WH-AR-1 and prepare a draft for North Supply. Do not contact the supplier.

| Destination | Permission | What the reviewer needs to know |
| --- | --- | --- |
| Inventory / WH-AR-1 | `inventory:read` | Check for at least 10 units at v7. |
| Reservations / SKU-42 | `inventory:reserve` | Hold 10. If the reply goes missing, look up the hold before retrying. |
| North Supply / draft | `orders:draft:write` | Create a draft only after the hold is confirmed. If creation definitely fails, release the hold. |

**On main at dbea7266** the TypeScript library validates [four operation contracts](src/examples/supplier-order-contracts.ts) and checks one action at a time. The table describes the workflow we want to run. No application receives these calls. The digest assumes a trusted approval store and does not authenticate a person.

**Limits** · The draft uses two local SQLite stores and a buyer journal. Its small English classifier explains evidence. It cannot authorize a write. A general runner, a fail-closed proxy and a self-hosted console remain targets. The earlier [in-memory rehearsal](docs/reservation.md#test-the-integration-draft) can void a draft and record the reversal. An email cannot be recalled. Unknown outcomes need investigation. We offer no universal rollback or exactly-once guarantee across providers.

**By 2036** we want a team to be able to switch agents or providers mid-job, prove what happened and contest a charge without surrendering credentials. The first test is a single interrupted order.

[Six demos and the year ahead](ROADMAP.md) · [Contribute](CONTRIBUTING.md) · [Progress](PROGRESS.md) · [Tanduna](https://tanduna.com/projects/intent-relay) · [GNU AGPL-3.0](LICENSE)

![Concept illustration of the approval checkpoint between an agent and business tools](docs/assets/cover.png)

[Illustration credits](docs/assets/IMAGES.md)
