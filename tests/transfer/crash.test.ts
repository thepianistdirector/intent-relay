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

it.each(["requested", "released"] as const)("recovers a killed R42 worker after %s", event => {
  const dir = mkdtempSync(join(tmpdir(), "relay-release-kill-"));
  try {
    const peer = Order.create(dir);
    try {
      peer.approve(peer.inspect().digest);
      peer.advance();
      peer.simulateCut();
      peer.approveRelease(peer.inspect().digest, ["inventory:release"]);
      if (event === "released") peer.requestRelease(peer.inspect().digest);
      const killed = spawnSync(process.execPath, ["--input-type=module", "-e", `
        import { Order } from "./dist/drill/src/transfer/order.js";
        import { Provider } from "./dist/drill/src/transfer/providers.js";
        const order = new Order(process.argv[1]);
        const record = Provider.prototype.record;
        Provider.prototype.record = function (id, phase) {
          record.call(this, id, phase);
          if (phase === process.argv[2]) process.kill(process.pid, "SIGKILL");
        };
        if (process.argv[2] === "requested") order.requestRelease(order.inspect().digest);
        else order.simulateRelease();
      `, dir, event], { encoding: "utf8" });
      expect(killed.signal, killed.stderr).toBe("SIGKILL");
      expect(() => peer.inspect()).toThrow(/reconcile R42/);
    } finally { peer.close(); }
    for (let i = 0; i < 2; i++) {
      const resumed = new Order(dir);
      try {
        expect(resumed.inspect().remedy).toBe(event);
        expect(resumed.audit().filter(line => line.includes("R42 recovered " + event))).toHaveLength(1);
        expect(resumed.history().drafts).toHaveLength(0);
      } finally { resumed.close(); }
    }
  } finally { rmSync(dir, { recursive: true }); }
}, 20_000);

it.each(["H42", "D42"] as const)("survives a process kill after %s and two fresh workers", key => {
  const dir = mkdtempSync(join(tmpdir(), "relay-kill-"));
  try {
    const buyer = Order.create(dir);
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
    const duplicate = [...reviewer.audit(), key + " confirmed by lookup"];
    expect(checkDrill(reviewer.inspect(), evidence, duplicate, key)).toContain("confirmation count");
    const wrong = reviewer.audit().map(line => line.replace("confirmed by receipt", "confirmed by lookup"));
    expect(checkDrill(reviewer.inspect(), evidence, wrong, key)).toContain("confirmation source");
    const forged = ["D42 submitting", "D42 confirmed by lookup", "H42 submitting"];
    expect(checkDrill(reviewer.inspect(), evidence, forged, "D42")).toContain("event order");
    const doubled = { ...evidence, holds: [...evidence.holds, ...evidence.holds] };
    expect(checkDrill(reviewer.inspect(), doubled, reviewer.audit(), key)).toContain("hold count");
    expect(checkDrill(reviewer.inspect(), evidence, [], key)).toContain("missing reconciliation");
    reviewer.close();
  } finally { rmSync(dir, { recursive: true }); }
}, 20_000);

it.each(["H42", "D42"])("recovers a killed intent before %s apply only after fresh approval", key => {
  const dir = mkdtempSync(join(tmpdir(), "relay-intent-"));
  try {
    const buyer = Order.create(dir);
    buyer.approve(buyer.inspect().digest);
    buyer.close();
    const killed = child(dir, "before-" + key);
    expect(killed.signal).toBe("SIGKILL");
    const next = new Order(dir);
    expect(next.inspect().pending).toBe(key);
    expect(next.advance("offline").decision).toBe("lookup");
    expect(next.advance().decision).toBe("approve");
    expect(() => next.advance()).toThrow(/approval/);
    expect(next.history().holds).toHaveLength(key === "H42" ? 0 : 1);
    expect(next.history().drafts).toHaveLength(0);
    next.approve(next.inspect().digest);
    next.close();
    for (let i = 0; i < 2; i++) expect(child(dir, "resume").stdout).toContain("complete");
    const done = new Order(dir);
    expect(done.history().holds).toHaveLength(1);
    expect(done.history().drafts).toHaveLength(1);
    done.close();
  } finally { rmSync(dir, { recursive: true }); }
}, 20_000);
