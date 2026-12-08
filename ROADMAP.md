# Intent Relay Roadmap

## 12-Month North Star

Build an open-source execution and governance layer for consequential AI agent work across external applications (`owner: 2026-12-08-intent-relay-intent-relay-north-star-e6b079`):

1. **TypeScript Library & Runtime:** Declarative effect contracts (JSON Schema + TypeScript), cryptographically bound change previews and approvals, durable step execution with provider reconciliation, bounded compensation paths, and a connector conformance kit for MCP and HTTP tools.
2. **Self-Hosted Service & Web UI:** A self-hosted control plane featuring a human approval console, multi-tenant policy and audit history, and an incident/recovery view for ambiguous or partial failures.

## Target Users & Contributors

- **Primary Users:** Developers and operations/infrastructure teams deploying MCP or tool-calling agents across multi-application workflows who need inspectable previews, strict approval boundaries, and honest failure recovery (`owner: 2026-12-08-intent-relay-intent-relay-audience-18e464`).
- **Contributors:** Engineers, domain experts, and connector maintainers contributing small effect contracts, partial-failure fixtures, conformance checks, and recovery recipes.

## Explicit Anti-Goals

Intent Relay will **not** promise (`owner: 2026-12-08-intent-relay-intent-relay-out-of-scope-d14daa`):

- Universal automatic rollback across external systems that lack a shared transaction manager.
- Fake "exactly-once" guarantees derived solely from local request IDs.
- Shared credential pooling across tenants or automatic production writes by default.

We keep the architecture open to a self-hosted web approval UI and dedicated workflow orchestration as real-world adoption grows.

---

## Milestones

Milestones are ordered by technical proof, not calendar promises. Each milestone advances only when its observable outcomes pass reproducible tests.

### M0 — Contributor-Ready Baseline (Current)

**Observable outcomes:**
- Repository documents direction, architecture boundaries, license (`AGPL-3.0`), and contribution flow (`README.md`, `ROADMAP.md`, `CONTRIBUTING.md`, `AGENTS.md`, `PROGRESS.md`).
- Contributor quests are published in Tanduna format (`tanduna/quests.json`) with matching GitHub `quest` issues and automated CI validation.

### W1 — Describe the Effects Before the Calls (`v0.1` Foundation)

**Goal:** Define a minimal, executable TypeScript contract around intent, permissions, reversibility limits, and partial-failure semantics.

- **W1-T1 — Operation & approval contracts:** Model `read`, `prepare`, `commit`, `reconcile`, and `compensate` with explicit permission scopes and reversibility classes (`reversible`, `compensatable`, `irreversible`).
  - *Observable outcome:* At least three supplier-order operations declare permissions and reversibility limits; approvals bind to canonical arguments and preconditions and automatically fail verification when either changes.
- **W1-T2 — Partial-failure scenario pack:** Formalize machine-readable failure scenarios for timeout-before-send, ambiguous post-commit timeout, duplicate delivery, stale external state, and irreversible failure.
  - *Observable outcome:* Every scenario explicitly states known state, unknown state, durable state, and safe next actions; ambiguous-commit scenarios mandate reconciliation rather than automatic rollback.

### W2 — A Synthetic Workflow With Real Semantics (`v0.1` Fixture & Preview)

**Goal:** Implement the smallest inspectable multi-service workflow with controllable failure injection and binding human previews.

- **W2-T1 — Inventory-to-draft-order fixture services:** Synthetic inventory, reservation, and draft-order services supporting deterministic pre-effect and post-effect failures, duplicate delivery, and external state drift.
  - *Observable outcome:* Happy path reaches intended final state across all three services; tests prove each service can fail before and after applying an effect.
- **W2-T2 — Human-readable change preview:** Deterministic preview generator (structured JSON + readable terminal/Markdown output) displaying affected records, scopes, reversibility classes, dependencies, and approval digest.
  - *Observable outcome:* A reviewer can identify every target record before execution; modifying quantity, target, or preconditions invalidates the previous approval.

### W3 — Execution That Admits Uncertainty (`v0.1` Release Gate)

**Goal:** Prove durable execution, reconciliation on ambiguous outcomes, and bounded compensation end-to-end (`owner: 2026-12-08-intent-relay-intent-relay-first-release-b92d7e`).

- **W3-T1 — Durable execution & reconciliation:** Persist step transitions atomically to disk, recover after crash/restart, reconcile `ambiguous` provider timeouts against provider state, and pause for human review when uncertainty persists.
  - *Observable outcome:* Crash-and-retry tests never silently duplicate supported idempotent effects; ambiguous outcomes pause rather than falsely reporting success.
- **W3-T2 — Bounded compensation paths & CLI showcase:** Explicit reverse-order compensation for reversible/compensatable steps and runnable CLI demos for the full synthetic workflow.
  - *Observable outcome:* Failed downstream order creation compensates the held reservation; any irreversible step explicitly refuses to be labeled "rolled back" and emits an actionable human recovery record.

### W4 — Connect Real Tools Deliberately (`v0.2`)

**Goal:** Prove interoperability and credential ownership boundaries with external MCP and HTTP tools.

- **W4-T1 — Connector conformance kit:** Executable test harness checking authorization boundaries, honest effect reporting, retry behavior, reconciliation, and false-success detection.
  - *Observable outcome:* Two independent connector implementations pass the conformance suite; a deliberately dishonest connector that falsely reports success is caught and failed.
- **W4-T2 — Low-risk real workflow pilot:** Connect explicitly approved sandbox/test accounts to a reversible workflow with narrow permissions.
  - *Observable outcome:* Operator can halt execution and inspect all emitted effects; credentials and unrelated account data never appear in exported run records.

### W5 — Self-Hosted Console, Policy Isolation & Agent Runtimes (`v0.3`)

**Goal:** Deliver the self-hosted web approval console, tenant isolation, and multi-runtime agent support.

- **W5-T1 — Tenant & policy isolation:** Per-team credentials, approval policies, and strict run visibility boundaries.
  - *Observable outcome:* Cross-tenant reads and writes fail at execution and retrieval boundaries; revoked credentials halt subsequent steps with an intelligible recovery state.
- **W5-T2 — Self-hosted approval UI & two agent runtimes:** Web console for inspecting previews, granting/rejecting bound approvals, and triaging ambiguous incidents, paired with two independent MCP/tool-calling agent clients sharing the exact same contract.
  - *Observable outcome:* Both runtimes produce identical previews and enforce the same approval digest; an agent cannot widen an operation's declared scope or recovery limits.

### W6 — An Open Recovery Commons (`v1.0`)

**Goal:** Make operational reliability across real connectors a maintained community asset.

- **W6-T1 — Failure & recovery drills:** Repeatable chaos drills covering process crashes, upstream API schema drift, and missing provider receipts.
  - *Observable outcome:* Published reproducible drill reports and operator incident runbooks that require no manual edits to internal run state.
- **W6-T2 — Supported connector catalog:** Bounded catalog documenting maintainer ownership, supported effect contracts, conformance evidence, and explicit unsupported-operation refusals.
  - *Observable outcome:* Every cataloged connector passes conformance CI; unsupported operations fail closed instead of falling back to unrestricted tool calls.

See [GitHub issue #1](https://github.com/thepianistdirector/intent-relay/issues/1) for active execution contracts (contributor quests in `tanduna/quests.json` land in T2). Note: [TASKS.md](TASKS.md) and `project-plan.json` are preserved as the earlier pre-implementation planning proposal and are superseded by this roadmap and issue `#1`.
