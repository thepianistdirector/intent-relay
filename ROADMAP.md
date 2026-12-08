# Intent Relay Roadmap

## What changes for the people who use it

Teams that let AI agents act on real systems today choose between agents that cannot finish real work and agents that can double-charge a customer, corrupt an order or stop halfway through a five-step job with nobody able to say what happened. **Intent Relay ends blind agent writes and silent half-finished jobs.** A person sees and approves the exact change; the approval breaks if the agent alters anything; after a crash or lost reply the provider is checked before any retry, and a person decides when the outcome stays unknown; and failures are undone honestly or handed to a person with clear steps.

Owner decisions behind this roadmap: `2026-12-08-intent-relay-intent-relay-north-star-e6b079`, `2026-12-08-intent-relay-intent-relay-ambition-104ec6`, `2026-12-08-intent-relay-intent-relay-audience-18e464`, `2026-12-08-intent-relay-intent-relay-first-release-b92d7e`, `2026-12-08-intent-relay-intent-relay-out-of-scope-d14daa`.

**Who it is for:** developers and operations teams running AI agents (MCP or tool calling) against real business apps, and the people who approve what those agents do. **Contributors** bring operation contracts, failure scenarios, connector test traps, undo recipes and console pieces.

**Where we are (December 2026):** the contract and approval layer is merged (PR #14). Everything below it — runner, recovery, MCP guard, connectors, console — is planned here and published as quests.

---

## Next 3 months (December 2026 – early March 2027)

Seven waves of one to two weeks. Each quest is small enough for one focused session or one agent run (size S or M), lists the quests it depends on, and is mirrored on [Tanduna](https://tanduna.com/projects/intent-relay), in [tanduna/quests.json](tanduna/quests.json) and as GitHub issues.

### Month 1 — learn how things break

We write down every common way a multi-app job fails, then build a practice world that fails on command, so every later feature is tested against the same truth without real accounts.

- **Wave 1 · Write down how multi-app jobs fail (Dec 9–15).** Done when every common failure is checked test data. Quests: IR-Q11 scenario format and loader; IR-Q12 timeout before send; IR-Q13 provider committed but reply lost; IR-Q14 duplicate delivery; IR-Q15 world changed after approval; IR-Q16 email sent, then a later step failed; IR-Q02 half-applied batch, then rate-limited; IR-Q17 one command to check every contract and scenario.
- **Wave 2 · A practice world you can break on purpose (Dec 16–29).** Done when a fake supplier system runs locally and fails on command. Quests: IR-Q18 inventory; IR-Q19 reservations with idempotency keys; IR-Q20 voidable draft orders; IR-Q21 an email service that cannot unsend; IR-Q22 switchable failures; IR-Q03 repeatable slow replies and timeouts; IR-Q23 scenarios drive the fake services.

### Month 2 — preview, run and undo honestly

A person approves a readable plan; the runner survives crashes and lost replies by checking the provider instead of guessing; failures are undone in reverse or handed to a person. The month ends with release v0.1 and a ten-minute demo.

- **Wave 3 · Show the change before it happens (Dec 30–Jan 12).** Done when a person reads every record a plan touches and any later edit voids the approval. Quests: IR-Q24 plan with one fingerprint; IR-Q25 change preview; IR-Q26 terminal and Markdown preview; IR-Q27 plan approval; IR-Q04 which field changed; IR-Q28 preview JSON Schema.
- **Wave 4 · Jobs that survive crashes and lost replies (Jan 13–26).** Done when a job can crash or lose a reply anywhere and resumes by checking the provider, never repeating or inventing a change. Quests: IR-Q29 step states; IR-Q30 crash-safe run log; IR-Q31 step-by-step runner; IR-Q32 resume after crash; IR-Q33 check the provider on lost replies; IR-Q34 re-check facts before each write; IR-Q05 verify a saved run log.
- **Wave 5 · Honest undo and the first release (Jan 27–Feb 9).** Done when failures are undone or handed to a person and `npm run demo` tells the whole story (v0.1). Quests: IR-Q35 reverse undo; IR-Q36 hand irreversible steps to a person; IR-Q06 multi-line order undo; IR-Q37 plain incident report; IR-Q38 ten-minute demo; IR-Q39 v0.1 acceptance suite; IR-Q40 getting-started guide.

### Month 3 — put it in front of real agents

An AI agent talking to an MCP server through Intent Relay reads freely but cannot write without a preview and a bound approval, and anyone writing a connector can prove it tells the truth.

- **Wave 6 · Guard a real MCP server (Feb 10–23).** Done when agents cannot change anything through MCP without a bound approval. Quests: IR-Q09 intercept MCP tool calls; IR-Q41 tool-to-contract config; IR-Q42 approve from the command line; IR-Q43 MCP proxy with a sample server; IR-Q44 secret-free run exports; IR-Q45 guide to guarding your MCP server.
- **Wave 7 · Prove connectors tell the truth (Feb 24–Mar 9).** Done when one command tries to trick a connector and reports pass or fail. Quests: IR-Q46 connector test kit; IR-Q07 a dishonest connector the kit must catch; IR-Q47 readable test report; IR-Q48 generic HTTP connector; IR-Q49 connector guide and template.

Three new quests were added on December 8 and published on Tanduna: IR-Q50 (a plain-words glossary, Wave 1), IR-Q51 (measure how much time the MCP guard adds, Wave 6) and IR-Q52 (run the connector test kit on every pull request, Wave 7). The shared two-week calendar for the same 50 quests (six waves, Dec 8 – Mar 1) is in [tanduna/quarter-plan.json](tanduna/quarter-plan.json); Tanduna moves to it once its re-plan feature ships.

Later quests already drafted: IR-Q08 (approval inbox HTTP API) and IR-Q10 (approval card renderer) belong to the console work in the third quarter.

---

## 12 months

The 12-month, 3-year and 5-year sections below are also kept in machine-readable form in [tanduna/roadmap.json](tanduna/roadmap.json), which feeds the Tanduna roadmap page; change both together (`node scripts/validate-roadmap.mjs` checks the file).

- **Quarter 1 (Dec 2026 – Feb 2027) — v0.1 and the first MCP guard.** At the end, someone can run a multi-step agent job against a practice system, approve it from a readable preview, crash it, and watch it recover honestly; and they can put a guard in front of one MCP server so an agent cannot write without approval. Today none of that runs end to end.
- **Quarter 2 (Mar – May 2027) — v0.2, real staging accounts.** Five or more connectors (code hosting, issue trackers, payments in test mode, chat webhooks, SQL staging) pass the connector test kit; an HTTP proxy mode joins the MCP proxy. At the end, a team points Claude, Codex or any MCP client at real staging accounts and every write is previewed and approved, and every failure is reconciled, undone where possible or handed to a person.
- **Quarter 3 (Jun – Aug 2027) — v0.3, the approval console.** A self-hosted console in one container: approval inbox, side-by-side diffs when an approval breaks, step timeline, triage for unknown outcomes and an emergency stop; team rules (reads auto-approved, two people for irreversible actions) and strict separation between teams. At the end, a whole team approves agent changes from a browser.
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
