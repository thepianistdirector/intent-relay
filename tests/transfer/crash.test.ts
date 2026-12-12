import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { beforeAll, expect, it } from "vitest";
import { Order } from "../../src/transfer/order.js";
import { checkDrill } from "../../src/transfer/check-drill.js";

beforeAll(() => {
  execFileSync(process.execPath, ["node_modules/typescript/bin/tsc", "--noEmit", "false",
    "--rootDir", ".", "--outDir", "dist/drill"]);
}, 60_000);

function child(dir: string, mode: string) {
  const result = spawnSync(process.execPath, ["scripts/transfer-worker.mjs", dir, mode], { encoding: "utf8" });
  expect(result.error).toBeUndefined();
  return result;
}

it.each(["H42", "D42"] as const)("survives a process kill after %s and two fresh workers", key => {
  const dir = mkdtempSync(join(tmpdir(), "relay-kill-"));
  try {
    const buyer = new Order(dir);
    const original = buyer.inspect();
    buyer.approve(original.digest);
    buyer.edit({ supplier: "West" });
    expect(() => buyer.advance()).toThrow(/approval/);
    expect(buyer.history()).toEqual({ holds: [], drafts: [] });
    buyer.approve(buyer.inspect().digest);
    buyer.close();

    const killed = child(dir, key);
    expect(killed.signal, killed.stderr).toBe("SIGKILL");
    const observer = new Order(dir);
    expect(observer.inspect().pending).toBe(key);
    expect(observer.history().holds).toHaveLength(1);
    expect(observer.history().drafts).toHaveLength(key === "H42" ? 0 : 1);
    observer.close();
    for (let i = 0; i < 2; i++) {
      const restart = child(dir, "resume");
      expect(restart.status, restart.stderr).toBe(0);
      expect(restart.stdout).toContain("complete");
    }

    const reviewer = new Order(dir);
    const evidence = reviewer.history();
    expect(checkDrill(reviewer.inspect(), evidence, reviewer.audit(), key)).toEqual([]);
    const doubled = { ...evidence, holds: [...evidence.holds, ...evidence.holds] };
    expect(checkDrill(reviewer.inspect(), doubled, reviewer.audit(), key)).toContain("hold count");
    expect(checkDrill(reviewer.inspect(), evidence, [], key)).toContain("missing reconciliation");
    reviewer.close();
  } finally { rmSync(dir, { recursive: true }); }
}, 20_000);
