# Blockers — Intent Relay

Items that require an owner (Lucas) decision, credentials, spend approval, or external unblock. Newest first; remove once resolved.

_No active blockers._

## Informational (Non-Blocking)

- **Tanduna page not yet loaded (2026-12-08 ~14:19Z):** Every `tanduna.*` MCP call (projects.get, tasks.list, tasks.get, projects.update_story) fails with Cloudflare error 1102 "Worker exceeded resource limits" (owner action required on Tanduna's side; do not retry blindly). The project page exists (`intent-relay`, public, AGPL-3.0) but its story is empty. The roadmap story and the 10 quests are ready in-repo (`ROADMAP.md`, `tanduna/quests.json`) to load once the Worker is healthy. Note: `tasks.create` only makes drafts that must be approved in the Tanduna web publication flow.
- **Quests waiting on parked work:** IR-Q02 to IR-Q10 depend on `W1-T2` to `W3-T2` (`W1-T2`, `W2-T1`, `W2-T2` are parked on `park/v0.1-w1t2-w3t1`; `W3` is not built). Only IR-Q01 is unblocked on `main` until the owner decides whether building resumes.
