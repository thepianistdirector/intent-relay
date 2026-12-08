# Intent Relay

**The open-source transaction, human-approval, and honest-recovery plane for AI agents working across real applications.**

Every team putting AI agents near real tools hits the same wall: lock agents inside read-only sandboxes where they cannot finish real work, or hand them live API tokens and hope they never double-charge a customer, corrupt an order, or crash halfway through a five-tool chain. Intent Relay is being built as an open-source TypeScript execution layer, MCP/HTTP relay proxy, and self-hosted approval console to turn proposed agent actions into declarative effect contracts, cryptographically bound change previews, durable reconciliation runs, and bounded compensation — with zero blind writes, zero silent duplicates, and zero fake rollback promises.

![Intent Relay: aspirational concept reference, not a product screenshot](assets/vision-concept.png)

## What Intent Relay Changes

- **Inspect before mutation:** Agents propose structured multi-step Change Plans; humans approve the exact target records, arguments, permissions, and preconditions. If a single field or upstream precondition shifts before commit, execution fails closed with a field-level diff.
- **Admit and resolve uncertainty:** External APIs do not share a transaction manager. When a provider times out after send, Intent Relay marks the step `ambiguous`, reconciles against provider truth, and pauses for operator evidence instead of silently retrying or fabricating success.
- **Recover honestly:** Reversible and compensatable steps run explicit reverse-order compensation on downstream failure; irreversible steps (like dispatching an external email or webhook) are never labeled "rolled back" and instead emit structured operator recovery guidance.
- **Scale from SDK to self-hosted control plane:** Start as a zero-lock-in TypeScript library and MCP proxy, then deploy the self-hosted web approval console with per-tenant credential isolation and community-certified connector contracts ([12-month roadmap](ROADMAP.md)).

## Current Status

- **Stage:** `M0` contributor-ready baseline and `W1-T1` (TypeScript workspace, declarative operation contracts and SHA-256 approval binding, PR #14) merged; 10 contributor quests open (`tanduna/quests.json`, GitHub issues `#3`–`#12`); next: the rest of `v0.1` (`W1-T2` to `W3`).
- **What `v0.1` proves first:** An end-to-end synthetic workflow (`inventory -> reservation -> draft order`) in TypeScript with declarative contracts, binding previews that invalidate on argument changes, disk-backed durable execution with reconciliation on ambiguous timeouts, and bounded compensation.
- **Honesty note:** No finished production UI or live connector catalog exists yet; the image above is an AI-generated concept reference ([provenance](assets/README.md)), not a screenshot. Live progress is tracked in [PROGRESS.md](PROGRESS.md) and [GitHub issue #1](https://github.com/thepianistdirector/intent-relay/issues/1).

## 12-Month Trajectory

| Quarter | Release | What Ships & What You Can Do |
|---|---|---|
| **Q1** | `v0.1` | TypeScript contract SDK, approval digest binding, partial-failure scenario pack, fault-injectable synthetic supplier-order workflow, durable execution & reconciliation, bounded compensation, CLI showcase. |
| **Q2** | `v0.2` | Fail-closed MCP/HTTP relay proxy, Connector Conformance Kit (with dishonest-connector traps), credential redaction, and 5+ real sandbox-tested connectors. |
| **Q3** | `v0.3` | Single-container self-hosted Approval Console (Web UI + HTTP API), multi-tenant policy & credential isolation, emergency kill switch, and parity across 3+ agent runtimes. |
| **Q4** | `v1.0` | Continuous chaos & recovery drills, Open Recovery Commons catalog of 25–50+ conformance-certified connectors, Postgres-backed orchestrator mode, and immutable audit exports. |

## How to Run

Requires Node.js `^22.12.0 || ^24.0.0 || >=26.0.0` (the `engines` range in `package.json`).

```bash
# Clone the repository
git clone https://github.com/thepianistdirector/intent-relay.git
cd intent-relay

# Install, typecheck and run the test suite
npm ci
npm run typecheck
npm test

# Repository hygiene and Tanduna quest catalog checks
node scripts/check-repo-hygiene.mjs
node scripts/validate-quests.mjs --self-test
node scripts/validate-quests.mjs
```

The suite currently covers the `W1-T1` contract layer (operation contracts and approval binding). A runnable `npm run demo` of the synthetic supplier-order showcase is planned for `W3`.

## How to Contribute

We welcome developers, SREs, ops/infra engineers, and connector maintainers contributing small, well-scoped vertical slices that ladder up to our 12-month roadmap — especially effect contracts, partial-failure fixtures, conformance checks, MCP proxy adapters, and approval UI components.

1. **Pick a quest via Tanduna or GitHub:**
   - **Open now:** [IR-Q01](https://github.com/thepianistdirector/intent-relay/issues/3) (an irreversible webhook or Slack notification contract example), the only quest whose prerequisite (`W1-T1`) is on `main`. All 10 quests are also loaded on [Intent Relay on Tanduna](https://tanduna.com/projects/intent-relay) as unpublished drafts; they become claimable there once the maintainer publishes them.
   - **Waiting on prerequisites:** IR-Q02 to IR-Q10 (GitHub issues `#4`–`#12`) each depend on a `v0.1` module (`W1-T2` to `W3-T2`) that is not on `main` yet; see `dependsOn` in [tanduna/quests.json](tanduna/quests.json). Do not start them until their prerequisite merges.
2. **Read [CONTRIBUTING.md](CONTRIBUTING.md) and [ROADMAP.md](ROADMAP.md):**
   - Check the quest's acceptance criteria, scope paths, and test command before coding.
3. **Open a focused GitHub PR:**
   - Write a failing test or reproducible check first, keep your diff tightly scoped to the quest, and include exact before/after command output in your PR description.

If you use a coding agent, give it one scoped quest, load [`.agents/skills/intent-relay-validation/SKILL.md`](.agents/skills/intent-relay-validation/SKILL.md), and verify every line and test result yourself before opening a PR.

## What We Do Not Promise

- **No universal automatic rollback** and **no fake exactly-once execution** across external APIs: when a provider cannot prove whether an effect landed, Intent Relay surfaces the uncertainty and requires reconciliation.
- **No shared credential pooling** and **no automatic production writes by default**: connector credentials stay owned by their operator, and irreversible actions require explicit policy and approval.

## Existing Work We Learn From

- [Model Context Protocol (MCP)](https://modelcontextprotocol.io/docs/getting-started/intro)
- [Temporal](https://docs.temporal.io/)
- [ServiceNow Action Fabric](https://www.servicenow.com/platform/action-fabric.html)

These are technical references, not partners or endorsements.

## License

Published under [GNU AGPL-3.0](LICENSE). See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution terms and [BLOCKERS.md](BLOCKERS.md) for open owner decisions.
