# Intent Relay Roadmap

## Purpose: What Changes for the World

Today, every team putting AI agents near real software faces a broken binary choice: **lock agents inside read-only toys that cannot finish real work, or hand them live API keys and hope they never double-charge a customer, corrupt an ERP order, or crash halfway through a five-tool chain.** When the third API call times out after mutating external state, prompts cannot prove what happened, rollbacks are a lie, and operators end up cleaning corrupted records by hand at 2 a.m.

**Intent Relay exists to end blind agent writes and silent partial failures.**

## 12-Month Vision (Ambitious & Concrete)

In 12 months, **Intent Relay becomes the open-source transaction, approval, and recovery plane for the agentic internet** (`owner: 2026-12-08-intent-relay-intent-relay-north-star-e6b079`, `2026-12-08-intent-relay-intent-relay-ambition-104ec6`):

1. **Drop-In Execution & Contract Layer (TypeScript SDK + MCP/HTTP Relay Proxy):** Any engineering or ops team can wrap an MCP server or HTTP API in under 30 minutes with declarative effect contracts (JSON Schema + TypeScript) declaring exact permissions, preconditions, idempotency, reconciliation queries, and honest reversibility limits (`reversible`, `compensatable`, `irreversible`).
2. **Self-Hosted Human Approval Console & Incident Control Plane (Web UI + API):** A single-container self-hosted service where operators inspect live, cryptographically bound Change Plans across Stripe, GitHub, Jira/Linear, ERPs, and internal APIs before a single mutation runs. If the agent, model, or upstream state shifts even one quantity, target ID, or precondition after approval, execution **fails closed** with an exact field-level diff.
3. **Crash-Proof Durable Execution & Honest Recovery:** Every step transition persists atomically. Ambiguous timeouts automatically reconcile against real provider truth instead of silently retrying or falsely claiming success; downstream failures trigger bounded reverse-order compensation for reversible/compensatable steps; uncompensatable or irreversible partial failures produce actionable, one-click operator incident runbooks instead of corrupted state.
4. **An Open Recovery Commons:** 25–50+ community-maintained, conformance-certified connector contracts and partial-failure recipes continuously tested against adversarial "dishonest connector" fault harnesses — making Intent Relay the default reliability layer across MCP clients and agent frameworks.

### What Has to Be True to Hit This Target

- **Enforcement lives at the execution boundary, never in prompts:** No LLM can widen an operation's declared scope, skip approval binding, or mark an irreversible action as rolled back.
- **Wrapping a real tool must stay fast and testable:** Authoring a new connector contract and running the conformance kit against synthetic fault fixtures must take under 30 minutes.
- **Zero credential pooling:** Self-hosted deployment preserves strict per-tenant credential ownership and redacts secrets from every preview, log, and audit export.
- **Radical honesty over marketing magic:** Every provider limitation is modeled explicitly in code so operators can trust what the console claims happened.

## Target Users & Contributors

- **Primary Users:** Developers and operations/infrastructure teams deploying MCP or tool-calling agents across multi-application workflows (`owner: 2026-12-08-intent-relay-intent-relay-audience-18e464`).
- **Contributors:** Engineers, SREs, and connector maintainers contributing operation contracts, partial-failure fixtures, conformance traps, compensation recipes, and self-hosted approval UI components.

## Explicit Anti-Goals

Intent Relay will **never** promise (`owner: 2026-12-08-intent-relay-intent-relay-out-of-scope-d14daa`):

- Universal automatic rollback across external systems that lack a shared transaction manager.
- Fake "exactly-once" execution inferred from local request IDs without provider proof.
- Shared credential pooling across tenants or automatic production writes by default.

We explicitly leave the door open to a full self-hosted web console and dedicated durable orchestrator as adoption grows.

---

## 12-Month Quarterly Arc & Milestones

Each milestone advances only when its observable outcomes pass reproducible tests in CI.

### Q1 (Months 1–3) — `v0.1` Core Protocol, Synthetic Truth & Durable Recovery (`W1`–`W3`)

**What ships:** TypeScript contract SDK, SHA-256 canonical approval binding, machine-readable partial-failure scenario pack, fault-injectable synthetic `inventory -> reservation -> draft order` services, human-readable change previews, file-backed durable execution & reconciliation loop, bounded reverse-order compensation, and a runnable CLI showcase (`owner: 2026-12-08-intent-relay-intent-relay-first-release-b92d7e`).

**What a user can do:** Run an entire multi-service agent workflow locally, inject mid-flight crashes and lost-response timeouts, watch stale approvals fail closed on a single mutated field, watch ambiguous commits reconcile without duplicating effects, and watch failed draft orders cleanly release held reservations while refusing to pretend an external supplier email was rolled back.

- **M0 — Contributor-Ready Baseline (Complete):** Governance, ambitious roadmap, `AGPL-3.0` license verification, GitHub Actions CI (`ubuntu-latest`), and 10 contributor quests (`tanduna/quests.json` + GitHub issues `#3`–`#12`).
- **W1 — Describe the Effects Before the Calls (`W1-T1`, `W1-T2`):**
  - *Status:* `W1-T1` done (PR #14: strict TypeScript workspace, operation contracts, canonical SHA-256 approval binding); `W1-T2` next.
  - *Observable outcome:* Core supplier-order operations (3+ canonical operations) declare permissions, phases (`read`/`prepare`/`commit`/`reconcile`/`compensate`), and reversibility limits; approvals bind cryptographically to canonical arguments/preconditions and fail verification on any change; partial-failure scenario pack specifies known/unknown state and mandates reconciliation on ambiguous timeouts.
- **W2 — A Synthetic Workflow With Real Semantics (`W2-T1`, `W2-T2`):**
  - *Observable outcome:* Synthetic inventory, reservation, and draft-order services execute end-to-end and inject controllable pre-apply and post-apply failures; human-readable previews surface affected records, scopes, and approval digests, invalidating prior approvals when quantity, target, or preconditions drift.
- **W3 — Execution That Admits Uncertainty (`W3-T1`, `W3-T2`):**
  - *Observable outcome:* Atomic disk persistence survives simulated process crashes; ambiguous timeouts reconcile against provider state without duplicating idempotent writes; bounded compensation releases held reservations on downstream failure while explicitly refusing to mark irreversible steps as rolled back.

### Q2 (Months 4–6) — `v0.2` Universal MCP Proxy, Connector Conformance Kit & Real Sandbox Pilots (`W4`)

**What ships:** Fail-closed MCP & HTTP relay proxy wrapping existing MCP servers with Intent Relay contracts, executable Connector Conformance Kit (including adversarial "dishonest connector" fixtures), credential-redacting run exporter, and 5+ real sandbox-tested connectors (e.g., GitHub, Linear/Jira, Stripe test mode, Slack/webhooks, SQL draft staging).

**What a user can do:** Point Claude, Codex, or any MCP client at Intent Relay in front of real staging/sandbox tools, inspect live cross-application change previews, approve exact payloads via CLI, halt mid-run to inspect every emitted effect, and run automated chaos conformance tests against their own custom connectors before enabling them for agents.

- **W4-T1 — Connector conformance kit & MCP proxy:**
  - *Observable outcome:* Undeclared mutating MCP tool calls fail closed; two independent connector implementations pass the conformance suite; a dishonest connector that falsely reports commit success or hides applied mutations is caught and failed deterministically.
- **W4-T2 — Low-risk real sandbox workflow pilot:**
  - *Observable outcome:* Operator runs a real reversible workflow against isolated sandbox accounts, can stop execution and inspect all effects, and automated redaction checks prove zero credentials or unrelated account data leak into exported run records.

### Q3 (Months 7–9) — `v0.3` Self-Hosted Approval Console (Web UI), Policy Engine & Multi-Runtime Support (`W5`)

**What ships:** Single-container self-hosted Intent Relay Control Plane (HTTP API + Web UI with live approval inbox, side-by-side invalidated-approval field diffs, step timeline, ambiguous-incident triage queue, and emergency kill switch), per-tenant credential & policy isolation (blast-radius limits, auto-approve reads, dual-approval for irreversible actions), and verified integrations for 3+ agent runtimes (MCP, Vercel AI SDK, LangGraph/Python bridge).

**What a user can do:** Deploy Intent Relay for an entire engineering or ops team; non-engineers and SREs inspect and approve multi-app agent change plans from a browser with full audit logs, revoke a team's token mid-run to halt downstream writes cleanly, and resolve ambiguous provider timeouts through guided incident views without touching raw state files.

- **W5-T1 — Tenant & policy isolation:**
  - *Observable outcome:* Cross-tenant reads, previews, approvals, and executions fail closed at API and runtime boundaries; mid-run credential revocation halts future steps and records an intelligible recovery state.
- **W5-T2 — Self-hosted approval console & multi-runtime parity:**
  - *Observable outcome:* Browser approval console enforces exact approval digest binding (`409` on drift) and renders XSS-safe diffs and irreversible warnings; at least two independent agent runtimes produce identical previews and cannot widen declared scope or recovery limits.

### Q4 (Months 10–12) — `v1.0` The Open Recovery Commons & Production Chaos Certification (`W6`)

**What ships:** Continuous chaos & recovery drill harness (process kills, upstream API schema drift, HTTP 429 partial batches, missing provider receipts), community-maintained catalog of 25–50+ conformance-certified connectors with public reliability matrices and explicit unsupported-operation refusals, high-availability Postgres-backed orchestrator mode, and compliance-grade immutable audit exports.

**What a user can do:** Run autonomous multi-app AI workflows in production across finance, DevOps, and customer operations with provable blast-radius boundaries, cryptographic approval trails, and community-verified recovery playbooks whenever third-party APIs fail.

- **W6-T1 — Repeatable failure & recovery drills:**
  - *Observable outcome:* Published reproducible drill reports across crash, drift, and missing-receipt scenarios; operators complete documented incident runbooks without editing internal run state.
- **W6-T2 — Certified Open Recovery Commons catalog:**
  - *Observable outcome:* Every cataloged connector lists a maintainer and passing conformance CI evidence; unsupported operations fail closed instead of falling back to unrestricted tool calls.

---

See [GitHub issue #1](https://github.com/thepianistdirector/intent-relay/issues/1) for active execution contracts and [tanduna/quests.json](tanduna/quests.json) (synced with GitHub issues `#3`–`#12`) for small, well-scoped quests laddering up to Q1–Q4. Note: [TASKS.md](TASKS.md) and `project-plan.json` are preserved as the earlier pre-implementation planning proposal and are superseded by this roadmap and issue `#1`.
