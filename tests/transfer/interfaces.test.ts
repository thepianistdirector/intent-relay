import { DatabaseSync } from "node:sqlite";
import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { Order, readReview } from "../../src/transfer/order.js";
import { createReadApi, createMcpSession } from "../../src/transfer/interfaces.js";
import { operate } from "../../src/transfer/assistant.js";

it("keeps API, MCP and module answers identical with a fixed host disclosure ceiling", async () => {
  const dir = mkdtempSync(join(tmpdir(), "relay-api-"));
  const order = Order.create(dir);
  try {
    order.approve(order.inspect().digest);
    order.advance("lost");
    order.quote(1450);
    const before = order.audit();
    const read = () => order.inspect();
    const api = createReadApi(read);
    const mcp = createMcpSession(read);
    const rpc = (method: string, params: object = {}) => mcp({ jsonrpc: "2.0", id: 1, method, params });
    expect(rpc("tools/list")).toHaveProperty("error");
    expect(rpc("initialize", { protocolVersion: "2025-06-18" })).toHaveProperty("result");
    expect(mcp({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeUndefined();
    expect(JSON.stringify(rpc("tools/list"))).not.toContain("intent.preview");
    const request = (name: string, args = {}) => new Request("http://localhost/operations/" + name, {
      method: "POST", body: JSON.stringify(args),
    });
    const args = { question: "retry the hold?" };
    const response = await api(request("assistant.ask", args));
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const advice = operate(read(), "assistant.ask", args);
    expect(await response.json()).toEqual(advice);
    const result = rpc("tools/call", { name: "assistant.ask", arguments: args });
    expect(result).toMatchObject({ result: { content: [{ type: "text", text: JSON.stringify(advice) }] } });
    for (const name of ["intent.preview", "order.advance", "approve", "handoff.prepare"]) {
      const input = name === "handoff.prepare" ? { selection: "terms" } : {};
      expect((await api(request(name, input))).ok).toBe(false);
      const denied = rpc("tools/call", { name, arguments: input });
      expect(denied).toMatchObject({ result: { isError: true } });
      expect(JSON.stringify(denied)).not.toMatch(/North|1450/);
    }
    expect(await (await createReadApi(read, "terms")(request("intent.preview"))).json()).toMatchObject({
      summary: read().summary,
    });
    expect(order.audit()).toEqual(before);
  } finally { order.close(); rmSync(dir, { recursive: true }); }
});

it("speaks newline-delimited MCP over a real read-only child process", () => {
  execFileSync(process.execPath, ["node_modules/typescript/bin/tsc", "--noEmit", "false", "--rootDir", ".",
    "--outDir", "dist/stdio"]);
  const dir = mkdtempSync(join(tmpdir(), "relay-stdio-"));
  const order = Order.create(dir);
  try {
    const frames = [
      { id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } },
      { method: "notifications/initialized" },
      { id: 2, method: "tools/list" },
      { id: 3, method: "tools/call", params: { name: "intent.preview", arguments: {} } },
      { id: 4, method: "tools/call", params: { name: "order.submit", arguments: {} } },
    ];
    const result = spawnSync(process.execPath, ["dist/stdio/src/transfer/mcp.js", dir, "--terms"], {
      input: frames.map(f => JSON.stringify({ jsonrpc: "2.0", ...f })).join("\n") + "\n", encoding: "utf8",
    });
    expect(result.status, result.stderr).toBe(0);
    const answers = result.stdout.trim().split("\n").map(line => JSON.parse(line));
    expect(answers.map(a => a.id)).toEqual([1, 2, 3, 4]);
    expect(answers[1].result.tools).toHaveLength(5);
    expect(answers[2].result.content[0].text).toContain("North");
    expect(answers[3].result.isError).toBe(true);
    expect(order.audit()).toEqual([]);
  } finally { order.close(); rmSync(dir, { recursive: true }); }
}, 60_000);

it.each([["D42"], ["H42,D42"], ["H42", "H42"], ["H42", "D42", "D42"]])(
  "refuses impossible journal confirmations through the read-only reader (%s)", (...confirmed) => {
    const dir = mkdtempSync(join(tmpdir(), "relay-invalid-"));
    try {
      Order.create(dir).close();
      const db = new DatabaseSync(join(dir, "review.db"));
      try {
        db.prepare("UPDATE orders SET body=json_set(body, '$.confirmed', json(?))").run(JSON.stringify(confirmed));
      } finally { db.close(); }
      expect(() => readReview(dir)).toThrow(/journal/);
    } finally { rmSync(dir, { recursive: true }); }
  },
);
