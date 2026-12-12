import { operate, operations } from "./assistant.js";
import type { Review } from "./order.js";
import type { Selection } from "./packet.js";

type Read = () => Review;
const headers = { "Cache-Control": "no-store" };

/** Embed behind an authenticated host. The handler never binds a port. */
export function createReadApi(read: Read, ceiling: Selection = "status") {
  return async (request: Request): Promise<Response> => {
    const match = /^\/operations\/([a-z.]+)$/.exec(new URL(request.url).pathname);
    if (request.method !== "POST" || !match) return new Response(null, { status: 404, headers });
    try {
      const params = await request.json();
      return Response.json(operate(read(), match[1]!, params, ceiling), { headers });
    } catch {
      return Response.json({ error: "Operation or input unavailable" }, { status: 400, headers });
    }
  };
}

function tools(ceiling: Selection) {
  return operations.filter(name => name !== "intent.preview" || ceiling === "terms").map(name => ({
    name,
    description: {
      "intent.preview": "Review the fictional supplier terms and permissions.",
      "commitments.inspect": "Read confirmed effects and the unresolved receipt.",
      "handoff.prepare": "Prepare a selective copy in memory. Grants no authority.",
      "recovery.plan": "Explain what needs evidence before the next action.",
      "assistant.ask": "Ask the offline assistant about the order.",
    }[name],
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: name === "assistant.ask" ? { question: { type: "string", maxLength: 500 } }
        : name === "handoff.prepare" ? { selection: { type: "string",
          enum: ceiling === "terms" ? ["status", "terms"] : ["status"] } } : {},
      required: name === "assistant.ask" ? ["question"] : [],
    },
  }));
}

const protocols = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createMcpSession(read: Read, ceiling: Selection = "status") {
  let phase: "start" | "initializing" | "active" = "start";
  return (message: unknown) => {
    const jsonrpc = "2.0";
    if (!object(message) || message.jsonrpc !== jsonrpc || typeof message.method !== "string") {
      return { jsonrpc, id: null, error: { code: -32600, message: "Invalid Request" } };
    }
    const { method, id, params } = message;
    if (id === undefined) {
      if (method === "notifications/initialized" && phase === "initializing") phase = "active";
      return;
    }
    if (typeof id !== "string" && !Number.isSafeInteger(id)) {
      return { jsonrpc, id: null, error: { code: -32600, message: "Invalid id" } };
    }
    const ok = (result: object) => ({ jsonrpc, id, result });
    const error = (code: number, message: string) => ({ jsonrpc, id, error: { code, message } });
    if (method === "ping") return ok({});
    if (method === "initialize" && phase === "start") {
      if (!object(params) || typeof params.protocolVersion !== "string") return error(-32602, "Missing version");
      phase = "initializing";
      return ok({
        protocolVersion: protocols.includes(params.protocolVersion) ? params.protocolVersion : protocols[0],
        capabilities: { tools: {} }, serverInfo: { name: "intent-relay-fixture", version: "0.0.1" },
      });
    }
    if (phase !== "active") return error(-32002, "Initialize first");
    if (method === "tools/list") return ok({ tools: tools(ceiling) });
    if (method !== "tools/call") return error(-32601, "Method not found");
    if (!object(params) || typeof params.name !== "string") return error(-32602, "Missing tool");
    try {
      const result = operate(read(), params.name, params.arguments, ceiling);
      return ok({ content: [{ type: "text", text: JSON.stringify(result) }] });
    } catch {
      return ok({ isError: true, content: [{ type: "text", text: "Operation or input unavailable" }] });
    }
  };
}
