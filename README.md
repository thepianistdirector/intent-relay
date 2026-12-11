# Intent Relay

**Would you approve a hold for 10 units if the agent could change it to 11 afterwards?**

For developers building tool-calling agents and the operations teams reviewing their work, Intent Relay binds an approval to the exact proposed change. Edit the quantity, destination or required stock version and the check fails.

**Try today** · Run the reservation test below. **First contribution** · [Review the local rehearsal](https://github.com/thepianistdirector/intent-relay/pull/113). Change the supplier after approval and check that the old decision cannot create a draft. [See the walkthrough](docs/reservation.md#test-the-integration-draft).

## Try the approval check

Use Node 22.12+ on the 22 line, Node 24, or Node 26+. The tests use synthetic data. No account, supplier connection or API key is needed.

```bash
git clone https://github.com/thepianistdirector/intent-relay.git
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

**On main at the December 11 baseline** the TypeScript library validates [four operation contracts](src/examples/supplier-order-contracts.ts) and checks one action at a time. The table describes the workflow we want to run. No application receives these calls. The digest assumes a trusted approval store and does not authenticate a person.

**Planned** work includes an editable preview, a durable runner, provider reconciliation, a tool guard and a self-hosted console. A draft can be voided with a record. An email cannot be recalled. Unknown outcomes need investigation. We offer no universal rollback or exactly-once guarantee across providers.

[Six demos and the year ahead](ROADMAP.md) · [Contribute](CONTRIBUTING.md) · [Progress](PROGRESS.md) · [Tanduna](https://tanduna.com/projects/intent-relay) · [GNU AGPL-3.0](LICENSE)

![Concept illustration of the approval checkpoint between an agent and business tools](docs/assets/cover.png)

[Illustration credits](docs/assets/IMAGES.md)
