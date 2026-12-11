# Intent Relay
> **Local supplier rehearsal** · [Edit a draft, lose a receipt and undo the order](docs/supplier-rehearsal.md) with `npm ci` and `npm run rehearse:supplier`. This isolated example uses synthetic data and has no external transport.

**Let AI agents change your business systems without blind writes or half-finished messes.**

![Intent Relay: an agent's changes pass through a preview and approval checkpoint before reaching business apps (illustration)](docs/assets/cover.png)

AI agents can now update stock, create orders, open tickets and send emails. Today a team has two bad choices: keep agents read-only, or hand them live keys and hope nothing goes wrong. When something does go wrong — a reply is lost, the third of five steps fails — nobody can say what actually happened, and people spend the night cleaning up by hand.

Intent Relay sits between the agent and your apps. Before anything changes, a person sees a plain preview of every record the agent will touch and approves exactly that; if the agent changes one number afterwards, the approval stops working. While the job runs, every step will be saved; after a crash or a lost reply, Intent Relay checks with the app before retrying, and asks a person when it still cannot tell what happened, instead of risking a double order. If a later step fails, earlier steps are undone in reverse where that is honestly possible, and anything that cannot be undone (an email already sent) goes to a person with clear instructions instead of a fake "rolled back".

**Who it is for:** developers and operations teams whose AI agents call external business apps, and the people who approve what those agents do.

**What works today:** the foundation is merged — a TypeScript library where every operation declares what it changes, what permissions it needs and whether it can be undone, plus approvals that are cryptographically tied to the exact arguments and checked before use.

**What does not exist yet:** the job runner, crash recovery, undo, the MCP guard, connectors for real apps and the approval web console. They are planned below as quests anyone can pick up.

**How you can help:** pick a quest on [Tanduna](https://tanduna.com/projects/intent-relay) or GitHub, write the failing test first, open a small pull request. Each quest is a substantial piece of work with a clear check.

## Roadmap

The full plan is in [ROADMAP.md](ROADMAP.md). In short:

### Next 3 months (December 2026 – March 2027)

- **Month 1 — learn how things break, and what a plan is.** Wave 1 *Write down failures, plans and approvals* (Dec 8–21) and Wave 2 *A practice world and previews people can read* (Dec 22–Jan 4): every common failure is checked test data, a practice supplier system runs with one command and fails on demand, and a person approves a readable plan whose approval names them, expires and breaks if anything changes.
- **Month 2 — run, recover and undo honestly.** Wave 3 *Jobs that survive crashes and lost replies* (Jan 5–18) and Wave 4 *Honest undo and the v0.1 release* (Jan 19–Feb 1): a runner that asks the app instead of guessing and is proven by killing it at every step, reverse undo, an emergency stop, and v0.1 as an npm-ready package with a ten-minute demo.
- **Month 3 — real agents, real connectors.** Wave 5 *Guard real agents* (Feb 2–15) and Wave 6 *Connectors that prove they are honest* (Feb 16–Mar 1): MCP and HTTP proxies where agents read freely but cannot write without approval, team rules and approvals from pull requests, and a test kit that real connectors (GitHub Issues, Slack, Stripe test mode, Postgres) pass.

### 12 months

- **By March 2027:** run a multi-step agent job against a practice system, approve it from a readable preview, crash it, and watch it recover honestly; guard one MCP server so an agent cannot write without approval.
- **By June 2027:** point Claude, Codex or any MCP client at real staging accounts (code hosting, issue trackers, payments in test mode, chat webhooks, SQL) where every write is previewed and approved, and every failure is reconciled, undone where possible or handed to a person.
- **By September 2027:** a whole team approves agent changes from a self-hosted web console, with team rules (reads auto-approved, two people for anything irreversible) and an emergency stop.
- **By December 2027 (v1.0):** run agent workflows in production on 25–50 community-certified connectors, with recovery drills and audit exports.

### 3 and 5 years

- **2029:** the way Intent Relay describes an action's effects is an open format that MCP servers and agent frameworks ship by default; hundreds of certified connectors cover the tools most teams use; auditors accept its approval records.
- **2031:** letting an agent write to a business system without a preview, a bound approval and an honest recovery path is seen as negligent as storing passwords in plain text. Half-finished agent jobs are recovered in minutes from a runbook, and small teams get the same safety as large ones for free.

![How a failed job is undone: earlier steps are released in reverse, the unknown step is checked, and an email that cannot be unsent goes to a person (illustration)](docs/assets/recovery-flow.png)

## How to Run

Requires Node.js `^22.12.0 || ^24.0.0 || >=26.0.0` (the `engines` range in `package.json`).

```bash
git clone https://github.com/thepianistdirector/intent-relay.git
cd intent-relay
npm ci
npm run typecheck
npm test

# Repository hygiene and quest catalogue checks
node scripts/check-repo-hygiene.mjs
node scripts/validate-quests.mjs --self-test
node scripts/validate-quests.mjs
```

Today the tests cover the contract and approval layer. `npm run demo` arrives with release v0.1 (Wave 4).

## How to Contribute

1. **Pick a quest.** The next three months are published as six two-week waves of quests on [Intent Relay on Tanduna](https://tanduna.com/projects/intent-relay), mirrored in [tanduna/quests.json](tanduna/quests.json) and as GitHub issues labeled [`quest`](https://github.com/thepianistdirector/intent-relay/issues?q=is%3Aissue+is%3Aopen+label%3Aquest). Start with a quest whose `dependsOn` quests have all merged; in Wave 1 that includes IR-Q53 (the failure format), IR-Q56 (the contract linter), IR-Q57 (the practice stock system), IR-Q59 (the crash-safe log) and IR-Q60 (plan approvals).
2. **Read [CONTRIBUTING.md](CONTRIBUTING.md)** and the quest's "done when" list, allowed paths and check command.
3. **Open a focused pull request:** failing test first, diff inside the allowed paths, before/after test output in the description.

If you use a coding agent, give it one quest, load [`.agents/skills/intent-relay-validation/SKILL.md`](.agents/skills/intent-relay-validation/SKILL.md), and check every line and test result yourself before opening the PR.

## What We Do Not Promise

- **No universal automatic rollback** and **no fake exactly-once execution** across external apps: when a provider cannot prove whether a change landed, Intent Relay says so and checks.
- **No shared credential pooling** and **no automatic production writes by default.**

## Existing Work We Learn From

- [Model Context Protocol (MCP)](https://modelcontextprotocol.io/docs/getting-started/intro)
- [Temporal](https://docs.temporal.io/)
- [ServiceNow Action Fabric](https://www.servicenow.com/platform/action-fabric.html)

These are technical references, not partners or endorsements. All images in this repository are AI-generated illustrations, not product screenshots ([details](docs/assets/IMAGES.md)).

## License

[GNU AGPL-3.0](LICENSE). See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution terms and [BLOCKERS.md](BLOCKERS.md) for open owner decisions.
