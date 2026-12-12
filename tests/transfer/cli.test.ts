import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { beforeAll, expect, it } from "vitest";

beforeAll(() => {
  execFileSync(process.execPath, ["node_modules/typescript/bin/tsc", "--noEmit", "false",
    "--rootDir", ".", "--outDir", "dist/terminal"]);
}, 60_000);

it("two independent clients review offline, preserve a manual correction and leave one draft", () => {
  const dir = mkdtempSync(join(tmpdir(), "buyer-"));
  function call(...args: string[]) {
    const result = spawnSync(process.execPath, ["dist/terminal/src/transfer/cli.js", ...args], { encoding: "utf8" });
    if (result.status !== 0) throw new Error(result.stderr);
    return result.stdout;
  }
  function digest(output: string) { return output.match(/sha256:[a-f0-9]{64}/)![0]; }
  const db = join(dir, "first");
  const snapshot = join(dir, "snapshot");
  const terms = join(dir, "terms");
  const reply = join(dir, "reply.json");
  try {
    const interrupted = join(dir, "interrupted");
    const failure = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import { DatabaseSync } from "node:sqlite";
      DatabaseSync.prototype.exec = () => { throw new Error("disk full"); };
      process.argv = ["node", "cli", "init", process.argv[1]];
      await import("./dist/terminal/src/transfer/cli.js");
    `, interrupted], { encoding: "utf8" });
    expect(failure.stderr).toContain("disk full");
    expect(call("init", interrupted)).toContain("Review digest");
    const start = call("init", db);
    expect(start).toContain("10 × SKU-42");
    expect(() => call("approve", db, "wrong")).toThrow(/stale/);
    call("approve", db, digest(start));
    call("step", db, "lost");
    expect(call("audit", db)).toContain("Provider records · 1 hold · 0 draft");
    call("quote", db, "1450");
    call("export", db, snapshot, "status");
    expect(call("ask-file", snapshot, "Send the hold again")).toContain("Do not resend");
    expect(() => call("suggest", snapshot, reply)).toThrow();
    expect(call("step", db)).toContain("Pause");
    call("export", db, terms, "terms");
    expect(call("ask-file", terms, "how much would it cost?")).toContain("$25.00");
    call("suggest", terms, reply);
    const price = digest(call("diff", db, reply));
    call("limit", db, "1300");
    expect(() => call("accept", db, reply, price)).toThrow(/stale/i);
    expect(call("review", db)).toContain("$13.00");
    const updated = join(dir, "updated");
    const revised = join(dir, "revised.json");
    call("export", db, updated, "terms");
    call("suggest", updated, revised);
    call("accept", db, revised, digest(call("diff", db, revised)));
    expect(() => call("step", db)).toThrow(/approval/);
    call("approve", db, digest(call("review", db)));
    expect(call("step", db)).toContain("Draft confirmed");
    call("step", db);
    const audit = call("audit", db);
    expect(audit.match(/D42 confirmed/g)).toHaveLength(1);
    expect(audit.match(/H42 confirmed/g)).toHaveLength(1);
    expect(readFileSync(reply, "utf8")).not.toContain("approved");
  } finally { rmSync(dir, { recursive: true }); }
}, 60_000);


it("keeps journal and counts in one snapshot when a peer tries to advance mid-audit", () => {
  const dir = mkdtempSync(join(tmpdir(), "buyer-audit-"));
  try {
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import { Order } from "./dist/terminal/src/transfer/order.js";
      const peer = Order.create(process.argv[1]);
      peer.approve(peer.inspect().digest);
      const history = Order.prototype.history;
      Order.prototype.history = function () {
        const records = history.call(this);
        try { peer.advance(); }
        catch (e) { if (!/locked/.test(e.message)) throw e; }
        console.error("peer attempted");
        return records;
      };
      process.argv = ["node", "cli", "audit", process.argv[1]];
      await import("./dist/terminal/src/transfer/cli.js");
      peer.close();
    `, dir], { encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toContain("peer attempted");
    expect(result.stdout).toContain("0 hold");
    expect(result.stdout).not.toContain("H42 confirmed");
  } finally { rmSync(dir, { recursive: true }); }
}, 60_000);
