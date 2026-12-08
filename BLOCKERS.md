# Blockers — Intent Relay

Items that require an owner (Lucas) decision, credentials, spend approval, or external unblock. Newest first; remove once resolved.

## 2026-12-08 — InstaBox CI runner daily starts limit reached (500/day UTC)
Task/PR: https://github.com/thepianistdirector/intent-relay/pull/2   Branch: task/T1@a67e72ce9ef39fc3b78283eef9aad49d99038e9d
Blocked on: Owner decision on whether public OSS repo `intent-relay` should stay on free GitHub-hosted `ubuntu-latest` runners or switch back to `instabox-small` after the UTC daily start quota resets (or extra starts are enabled by owner).
Options: (a) Keep free `ubuntu-latest` for this public OSS repo ($0, 0 InstaBox starts) / (b) Switch to `instabox-small` once daily starts reset or extra starts ($0.05/start) are enabled.   Recommendation: (a) for public OSS CI.
Evidence: `instabox ci` job `147498006304` (`CI / verify`, `instabox-small`) refused on 2026-12-08: `starts per day limit reached: all 500 starts the pro plan includes today (UTC) are used. New ones can start again in 10 hours 22 minutes.` Temporary reversible fallback to `ubuntu-latest` applied to unblock pre-launch PRs before 18:30Z.

## Informational (Non-Blocking)

- **Tanduna MCP Publishing:** Local quests and matching GitHub issues are prepared in-repo (`tanduna/quests.json` in T2). Remote publication to `tanduna.com` via `tanduna.*` MCP tools will run as soon as Lucas's root thread announces MCP access is ready.
