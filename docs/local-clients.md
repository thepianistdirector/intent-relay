# Bring another client to the review

Build once with `npm ci` and `npm run relay -- --help` on Node 24. Use the [buyer walkthrough](portable-order.md) to initialize a fictional order. Keep the buyer directory local. For disconnected review share the selective copy described in the walkthrough.

## Five shared operations

| Operation | Default access | Result |
| --- | --- | --- |
| `commitments.inspect` | Status | Confirmed and uncertain receipt keys |
| `recovery.plan` | Status | Next safe decision and explanation |
| `assistant.ask` | Status | Offline answer to a short English question |
| `handoff.prepare` | Status | A copy in memory, with optional terms only when permitted |
| `intent.preview` | Terms only | Buyer terms, destination and permissions |

The host controls the disclosure ceiling. A caller cannot raise it. None of these operations submits, edits or approves an order. The MCP process opens only the read-only journal connection. Direct filesystem privileges still matter. Use an exported copy if the recipient should have no access to the buyer's machine.

## Stdio MCP

Start the compiled module directly with Node. A client needs the absolute path to the built module and the buyer directory. Keep stdout reserved for protocol messages.

```bash
node dist/terminal/src/transfer/mcp.js buyer
```

The optional host argument `--terms` explicitly reveals supplier and pricing information. A compatible client initializes the session, sends the initialized notification, lists tools and calls one. Each line below is a separate input frame.

```jsonl
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"local-review","version":"1"}}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"assistant.ask","arguments":{"question":"Can I send the hold again?"}}}
```

## Callable module and HTTP adapter

The caller supplies the reader. For a local test in an ES module, run the following from the repository root after initialization.

```js
import { readReview } from "./dist/terminal/src/transfer/order.js";
import { createReadApi } from "./dist/terminal/src/transfer/interfaces.js";
import { operate } from "./dist/terminal/src/transfer/assistant.js";

const read = () => readReview("buyer");
console.log(operate(read(), "recovery.plan"));
const api = createReadApi(read);
const response = await api(new Request("http://localhost/operations/recovery.plan", {
  method: "POST", body: "{}",
}));
console.log(await response.json());
```

This adapter handles an in-memory Request. There is no listener, authentication layer or public endpoint. A host must authorize the caller before invoking it.

## Client boundaries

Codex, Claude Code, Antigravity, T3 Code and other clients are interoperability targets. Only local protocol frames and module parity are tested here. Keep each client's sign-in in that client. Do not relay consumer tokens. An embedded SDK or remote model requires its own supported provider route, authorization and cost agreement. This fixture offers only local analysis. There is no silent fallback.

Run `npm test -- tests/transfer/interfaces.test.ts` to compare the API, MCP and module, verify denied writes and exercise a real child process.
