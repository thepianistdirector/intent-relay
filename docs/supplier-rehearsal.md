# The missing reservation receipt

Use Node 24 from this branch. The terminal runs one synthetic order against fresh in-memory services. The only files it creates are local build output and a temporary audit log. No credentials, real orders or messages are involved.

```bash
npm ci
npm run rehearse:supplier
```

Read the destination, permissions and stock balance. Type each command on its own line. To decline, type `quit` before running. Approving alone never places an order.

| Type | What to inspect |
| --- | --- |
| `approve` | The local buyer approves ten units for North Supply for ten minutes. |
| `edit 11 west` | West Supply replaces North Supply. The proposed balance changes to 39. |
| `run` | The old approval fails before any provider write. Even restoring the original values requires fresh approval. |
| `approve` | Check the new destination and digest. |
| `run lost` | The hold service applies H42 but loses the reply. The draft waits. |
| `retry` | The service returns hold-1 for H42. Only then does the draft service record D42. |
| `retry` | No further request is pending. |
| `undo` | Void D42 first and release the hold once. The original 50 units are available again. |
| `audit` | Follow the hold from sending through ambiguous to committed, then inspect both compensation records. |
| `quit` | End the session. The printed JSON Lines file remains in temporary storage until cleaned up. |

## Break a different step

Start a new session and type `approve` before each case.

- `run before` times out before submission. Use `retry` to make the first write.
- `run stale` simulates another buyer changing stock. The version check stops this order.
- `run refused` leaves a confirmed hold and a rejected draft. Inspect `audit`, then `undo` to release the hold.
- `run unknown` followed by `retry` cannot establish whether the hold landed. An operator must check H42. Further retries and undo are blocked.
- `run` takes the normal path. Only a draft is created. Sending email would require separate permission and cannot be undone.

## Check the evidence

```bash
npm run typecheck
npm test -- tests/rehearsal/supplier.test.ts tests/fixtures/reservation.test.ts
```

The tests compare provider stock, version, hold count, draft and log. The duplicate-delivery test calls the hold service twice with the same key. The retry command checks the provider first. These are separate protections.

This is a single-process rehearsal with fixed IDs, a simulated buyer and a single log writer. The audit survives exit but the services do not. It cannot resume a crashed job, authenticate a reviewer, protect real applications or establish exactly-once delivery outside the fixture.
