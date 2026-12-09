# Intent Relay Roadmap

## What changes for the people who use it

Teams that let AI agents act on real systems today choose between agents that cannot finish real work and agents that can double-charge a customer, corrupt an order or stop halfway through a five-step job with nobody able to say what happened. **Intent Relay ends blind agent writes and silent half-finished jobs.** A person sees and approves the exact change; the approval breaks if the agent alters anything; after a crash or lost reply the provider is checked before any retry, and a person decides when the outcome stays unknown; and failures are undone honestly or handed to a person with clear steps.

Owner decisions behind this roadmap: `2026-12-08-intent-relay-intent-relay-north-star-e6b079`, `2026-12-08-intent-relay-intent-relay-ambition-104ec6`, `2026-12-08-intent-relay-intent-relay-audience-18e464`, `2026-12-08-intent-relay-intent-relay-first-release-b92d7e`, `2026-12-08-intent-relay-intent-relay-out-of-scope-d14daa`.

**Who it is for:** developers and operations teams running AI agents (MCP or tool calling) against real business apps, and the people who approve what those agents do. **Contributors** bring operation contracts, failure scenarios, connector test traps, undo recipes and console pieces.

**Where we are (December 2026):** the contract and approval layer is merged (PR #14). Everything below it (runner, recovery, MCP and HTTP guards, connectors, console) is planned here and published as quests.

---

## Next 3 months (December 2026 – March 2027)

Six two-week waves, 46 quests. Each quest is a substantial piece of work that changes something a user can see, lists the quests it depends on, and is mirrored on [Tanduna](https://tanduna.com/projects/intent-relay), in [tanduna/quests.json](tanduna/quests.json) and as GitHub issues. Quests in a later wave open once the quests they depend on are done.

### Month 1 — learn how things break, and what a plan is

- **Wave 1 · Write down failures, plans and approvals (Dec 8–21).** Done when every common multi-app failure is checked test data, a practice stock system runs locally, a job's steps are logged crash-safely and a whole plan can be approved and voided. Quests: IR-Q53 one checked format for failures, with a command that validates them; IR-Q54 lost-reply failures (timeouts, committed but unanswered, duplicates); IR-Q55 stale approvals, irreversible steps and half-applied batches; IR-Q56 explain unsafe contracts before they run; IR-Q57 practice stock and reservations; IR-Q58 practice draft orders and a mailbox that cannot unsend; IR-Q59 crash-safe step log with honest states; IR-Q60 approve a whole plan, voided by any change; IR-Q01 an irreversible notification contract example.
- **Wave 2 · A practice world and previews people can read (Dec 22–Jan 4).** Done when the practice world fails on command and a person approves a readable preview from a terminal, with approvals that name the approver and expire. Quests: IR-Q61 reproducible failures from any scenario; IR-Q62 the practice world in one command; IR-Q63 readable previews in a published format; IR-Q64 previews for terminals and pull requests, with the exact field that changed; IR-Q65 approver identity and expiry; IR-Q66 approve from the command line; IR-Q67 share run records without secrets.

### Month 2 — run, recover and undo honestly (v0.1)

- **Wave 3 · Jobs that survive crashes and lost replies (Jan 5–18).** Done when an approved plan runs step by step, survives being killed anywhere and, in the practice world, ends every step with exactly one effect; with real apps a lost reply is reconciled with the app or left as unknown for a person, never retried blind. Quests: IR-Q68 the runner, re-checking facts before each write; IR-Q69 reconcile lost replies and resume after crashes; IR-Q70 audit a run log from the outside; IR-Q71 kill the runner at every step to prove it; IR-Q72 many jobs at once without clashing; IR-Q73 triage unknown outcomes; IR-Q74 rehearse a plan before approving it.
- **Wave 4 · Honest undo and the v0.1 release (Jan 19–Feb 1).** Done when failed jobs are undone in reverse, what cannot be undone goes to a person, everything stops on one command, and v0.1 is an npm-ready package with a ten-minute demo (publishing it is a maintainer release step). Quests: IR-Q75 reverse undo down to order lines; IR-Q76 human recovery tasks and incident reports; IR-Q77 emergency stop; IR-Q78 the v0.1 acceptance suite; IR-Q79 demo, getting-started guide and glossary; IR-Q80 guard your own TypeScript agent; IR-Q81 an npm-ready package with a stable API.

### Month 3 — real agents, real connectors

- **Wave 5 · Guard real agents (Feb 2–15).** Done when Claude Code, Codex or any MCP or HTTP agent works through Intent Relay: reads pass, writes wait for an approval given in a terminal or a pull request, under team rules. Quests: IR-Q82 check MCP tool calls against contracts; IR-Q83 the MCP proxy with guide and measured overhead; IR-Q84 tested configs for MCP clients; IR-Q85 team rules and two-person approval; IR-Q86 approve from a pull-request comment; IR-Q87 an HTTP proxy for REST agents; IR-Q88 replay a run for review; IR-Q89 OpenTelemetry tracing.
- **Wave 6 · Connectors that prove they are honest (Feb 16–Mar 1).** Done when a test kit catches connectors that lie and the first real connectors pass it and publish their results. Quests: IR-Q90 the connector test kit and its dishonest test connector; IR-Q91 any REST API as a connector; IR-Q92 connector template, guide and CI check; IR-Q93 GitHub Issues; IR-Q94 Slack; IR-Q95 Stripe test mode; IR-Q96 Postgres staging databases; IR-Q97 the connector catalogue.

On December 9 the quarter was re-planned after a quality review: 49 small quests that split one piece of work into several (one scenario file, one fake service or one renderer each) were merged into 24 substantial quests, and 21 new quests were added. Each new quest names the earlier quests it replaces; `supersededQuests` in [tanduna/quests.json](tanduna/quests.json) maps every old id to its replacement, and [tanduna/quarter-plan.json](tanduna/quarter-plan.json) holds the waves with their Tanduna task ids.

Later quests already drafted: IR-Q08 (approval inbox HTTP API) and IR-Q10 (approval card renderer) belong to the console work in the third quarter.

---

## 12 months

The 12-month, 3-year and 5-year sections below are also kept in machine-readable form in [tanduna/roadmap.json](tanduna/roadmap.json), which feeds the Tanduna roadmap page; change both together (`node scripts/validate-roadmap.mjs` checks the file).

- **Quarter 1 (Dec 2026 – Feb 2027) — v0.1, then real agents and the first real connectors.** At the end, someone can run a multi-step agent job against a practice system, approve it from a readable preview, crash it, and watch it recover honestly; MCP and HTTP agents cannot write without a bound approval under team rules; and a test kit certifies the first connectors (GitHub Issues, Slack, Stripe test mode, Postgres) against recorded fixtures. Today none of that runs end to end.
- **Quarter 2 (Mar – May 2027) — v0.2, real staging accounts.** Ten or more connectors pass the connector test kit against real staging accounts, with recovery drills that kill jobs and lose replies on purpose. At the end, a team points Claude, Codex or any MCP client at real staging accounts and every write is previewed and approved, and every failure is reconciled, undone where possible or handed to a person.
- **Quarter 3 (Jun – Aug 2027) — v0.3, the approval console.** A self-hosted console in one container: approval inbox, side-by-side diffs when an approval breaks, step timeline, triage for unknown outcomes, and the emergency stop and team rules (reads auto-approved, two people for irreversible actions) managed from the browser, with strict separation between teams. At the end, a whole team approves agent changes from a browser.
- **Quarter 4 (Sep – Nov 2027) — v1.0, the Open Recovery Commons.** 25–50 community-maintained, certified connectors with public reliability results, scheduled recovery drills (process kills, API changes, partial batches, missing receipts), a Postgres-backed orchestrator and audit exports. At the end, teams run agent workflows in production with provable limits and records an auditor can read.

## 3 years (end of 2029)

Intent Relay is the default safety layer for agents that write. The way it describes an action — what changes, what it needs, whether it can be undone, how to check it — has become an open format that MCP servers and agent frameworks publish by default. Hundreds of certified connectors cover the business tools most teams use, from ERPs and payments to tickets, code and cloud. An operations team can let agents work across all of them and every change is previewed, bound to an approval, and either recoverable or explicitly handed to a person. Auditors and insurers accept its approval and recovery records.

## 5 years (end of 2031)

Letting an agent write to a business system without a preview, a bound approval and an honest recovery path is seen as negligent as storing passwords in plain text. Most organisations that let agents act run them through an open transaction layer governed by a neutral foundation — Intent Relay or the standard it seeded. Small teams get the same safety as large ones for free, and a half-finished agent job is a boring event recovered in minutes from a runbook instead of a night of manual cleanup.

## What has to be true

- **Enforcement lives where the call happens, never in prompts.** No model can widen an operation's permissions, skip approval binding or mark an irreversible action as undone.
- **Wrapping a real tool stays fast.** Writing a contract and passing the connector test kit takes under 30 minutes.
- **No credential pooling.** Each team keeps its own credentials; previews, logs and exports never contain secrets.
- **Honesty over magic.** Every provider limitation is modelled in code, so people can trust what Intent Relay says happened.

## What we will never promise

- Universal automatic rollback across systems that share no transaction manager.
- Exactly-once execution inferred from a local request ID without the provider's proof.
- Shared credential pooling or automatic production writes by default.
