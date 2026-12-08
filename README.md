# Intent Relay

**Preview, approve, and recover AI-driven work across the tools your organization already uses.**

An agent can call five external tools, but external APIs do not share a transaction manager: when the third call times out after mutating state, who proves what happened and recovers safely? Intent Relay is being built as an open-source TypeScript execution layer and self-hosted approval control plane to turn proposed agent changes into declarative effect contracts, cryptographically bound human previews, durable reconciliation runs, and honest bounded compensation.

![Intent Relay: aspirational concept reference, not a product screenshot](assets/vision-concept.png)

## Current Status

- **Stage:** Transitioning from contributor-ready baseline (`M0`) into `v0.1` TypeScript implementation (`W1`–`W3`).
- **What exists today:** Vision and architecture boundaries, 6-wave [roadmap](ROADMAP.md), validation skill ([`.agents/skills/intent-relay-validation/SKILL.md`](.agents/skills/intent-relay-validation/SKILL.md)), contributor guidelines ([CONTRIBUTING.md](CONTRIBUTING.md)), repository hygiene CI, and live execution tracking in [PROGRESS.md](PROGRESS.md) and GitHub issue `#1`.
- **What `v0.1` will prove:** An end-to-end synthetic workflow (`inventory -> reservation -> draft order`) in TypeScript demonstrating declarative effect contracts, readable change previews whose approvals invalidate when arguments change, durable execution with reconciliation on ambiguous timeouts, and bounded compensation that never pretends an irreversible step was rolled back.
- **Honesty note:** The image above is an AI-generated concept reference ([provenance](assets/README.md)), not a screenshot of a finished UI.

## How to Run

Requires Node.js 22+.

```bash
# Clone the repository
git clone https://github.com/thepianistdirector/intent-relay.git
cd intent-relay

# Run the current repository hygiene checks
node scripts/check-repo-hygiene.mjs
```

Once the `v0.1` TypeScript workspace lands in `W1`–`W3`, `npm ci && npm test` will run the contract, scenario, fixture, preview, durable execution, and compensation test suites, and `npm run demo` will run the synthetic supplier-order showcase.

## How to Contribute

We welcome developers, ops/infra engineers, and connector maintainers contributing small, reviewable vertical slices—especially effect contracts, partial-failure fixtures, conformance checks, and compensation recipes.

1. **Pick a quest via Tanduna or GitHub:**
   - Browse [Intent Relay on Tanduna](https://tanduna.com/projects/intent-relay) (starting with [W1-T1: Specify operation and approval contracts](https://tanduna.com/p/intent-relay/tasks/tsk_008dcae410ef951971030363f82adef9)) or open GitHub issues labeled [`quest`](https://github.com/thepianistdirector/intent-relay/issues?q=is%3Aissue+is%3Aopen+label%3Aquest) and [`good first issue`](https://github.com/thepianistdirector/intent-relay/issues?q=is%3Aissue+is%3Aopen+label%3Agood+first+issue).
2. **Read [CONTRIBUTING.md](CONTRIBUTING.md) and [ROADMAP.md](ROADMAP.md):**
   - Check the quest's acceptance criteria, scope paths, and test command before coding.
3. **Open a focused GitHub PR:**
   - Write a failing test or reproducible check first, keep your diff scoped to the quest, and include the exact command output in your PR description.

If you use a coding agent, give it one scoped quest, load [`.agents/skills/intent-relay-validation/SKILL.md`](.agents/skills/intent-relay-validation/SKILL.md), and review every line and test output before opening a PR.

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
