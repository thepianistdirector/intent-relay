# Intent Relay

**Your agent reserved ten parts. The reply went missing. Now a second agent sees a higher price. Should it order again?**

Stop and check the receipt. Intent Relay helps developers and operations teams review exactly what an agent may change and hand unfinished work to another reviewer. The buyer keeps control of the budget.

**Try today** · The merged TypeScript library checks single actions. [Change one approval](#try-the-approval-check) using fictional data. No account, supplier connection or model subscription is required.

**First contribution** · [Change one field](docs/reservation.md) and verify that an old approval cannot authorize the new destination. For the multi-tool example, see the [optional handoff drafts](PROGRESS.md#supplier-handoff-drafts). They use separate fixtures and require a separate checkout.

## Try the approval check

Use Node 24 for both exercises. The optional SQLite handoff requires at least 22.13.0 on Node 22. For the main checkout, use the range below.

Requires Node.js `^22.12.0 || ^24.0.0 || >=26.0.0` (the `engines` range in `package.json`).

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

**Limits** · The [handoff draft](PROGRESS.md#supplier-handoff-drafts) uses two local SQLite stores and a buyer journal. Its small English classifier explains evidence. It cannot authorize a write. A general runner, a fail-closed proxy and a self-hosted console remain targets. The earlier [in-memory rehearsal](docs/reservation.md#test-the-integration-draft) can void a draft and record the reversal. An email cannot be recalled. Unknown outcomes need investigation. We offer no universal rollback or exactly-once guarantee across providers.

**By 2036** we want a team to be able to switch agents or providers mid-job, prove what happened and contest a charge without surrendering credentials. The first test is a single interrupted order.

[Six demos and the year ahead](ROADMAP.md) · [Contribute](CONTRIBUTING.md) · [Progress](PROGRESS.md) · [Tanduna](https://tanduna.com/projects/intent-relay) · [GNU AGPL-3.0](LICENSE)

![Concept illustration of the approval checkpoint between an agent and business tools](docs/assets/cover.png)

[Illustration credits](docs/assets/IMAGES.md)
