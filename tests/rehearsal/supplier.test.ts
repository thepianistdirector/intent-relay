import { fsyncSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { RunLog } from "../../src/engine/run-log.js";
import { Rehearsal } from "../../src/rehearsal/supplier.js";

const dirs: string[] = [];
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "relay-order-"));
  dirs.push(dir);
  const path = join(dir, "audit.jsonl");
  return { session: new Rehearsal(new RunLog(path)), log: new RunLog(path) };
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

it("previews every permission, blocks unapproved work, rejects invalid edits and binds supplier and quantity", () => {
  const { session, log } = fixture();
  const preview = session.command("preview");
  for (const label of ["WH-AR-1", "SKU-42", "North Supply", "inventory:read", "inventory:reserve",
    "orders:draft:write", "50 → 40", "release", "void", "No email"]) expect(preview).toContain(label);
  expect(session.command("run")).toContain("Approval required");
  expect(session.command("edit -3 east")).toContain("Usage");
  session.command("approve");
  expect(session.command("edit 11 west")).toContain("50 → 39");
  expect(session.command("run")).toContain("draft: arguments");
  expect(session.snapshot()).toMatchObject({ stock: 50, holds: [], draft: null });
  expect(log.read().events.some(e => e.detail?.includes("stale"))).toBe(true);
  session.command("approve");
  session.command("edit 11 north");
  expect(session.command("run")).toContain("draft: target");
  session.command("approve");
  session.command("run");
  expect(session.snapshot()).toMatchObject({ stock: 39, draft: { qty: 11, supplier: "north" } });
});

it.each(["before", "lost"])("recovers a %s timeout once and keeps provider evidence on disk", mode => {
  const { session, log } = fixture();
  session.command("approve");
  expect(session.command("run " + mode)).toContain("retry");
  expect(session.snapshot().stock).toBe(mode === "lost" ? 40 : 50);
  expect(session.snapshot().draft).toBeNull();
  session.command("retry");
  session.command("retry");
  session.command("run");
  const state = session.snapshot();
  expect(state.holds).toHaveLength(1);
  expect(state).toMatchObject({ stock: 40, version: 2, draft: { id: "D42", status: "draft" } });
  const events = log.read().events;
  expect(events.filter(e => e.step === "draft" && e.state === "committed")).toHaveLength(1);
  if (mode === "lost") {
    expect(events.filter(e => e.step === "hold").map(e => e.state)).toEqual(["sending", "ambiguous", "committed"]);
    expect(events.find(e => e.evidence?.kind === "reconcile")?.evidence?.ref).toBe("hold-1");
  }
  expect(session.command("audit")).toContain("D42");
  session.command("undo");
  session.command("undo");
  expect(session.snapshot()).toMatchObject({ stock: 50, version: 3, draft: { status: "void" } });
  expect(log.read().events.filter(e => e.state === "compensated").map(e => e.step)).toEqual(["draft", "hold"]);
});

it("keeps an unknown outcome visible without sending or releasing again", () => {
  const { session, log } = fixture();
  session.command("approve");
  session.command("run unknown");
  expect(session.command("retry")).toContain("operator");
  session.command("retry");
  session.command("undo");
  expect(session.snapshot()).toMatchObject({ stock: 40, draft: null });
  expect(log.read().states.get("hold")).toBe("waiting");
});

it("exposes a partial failure and releases only the confirmed hold on request", () => {
  const { session, log } = fixture();
  session.command("approve");
  expect(session.command("run refused")).toContain("undo");
  expect(session.snapshot()).toMatchObject({ stock: 40, draft: null });
  session.command("undo");
  expect(session.snapshot().stock).toBe(50);
  expect(log.read().states.get("draft")).toBe("failed");
});

it("checks fresh stock and rejects a changed version before any hold", () => {
  const { session } = fixture();
  session.command("approve");
  expect(session.command("run stale")).toContain("version");
  expect(session.snapshot()).toMatchObject({ holds: [], draft: null });
});

it("requires fresh approval even if an edit is reverted", () => {
  const { session } = fixture();
  session.command("approve");
  session.command("edit 11 west");
  session.command("edit 10 north");
  expect(session.command("run")).toContain("stale");
  expect(session.snapshot().stock).toBe(50);
});

it("reconciles a lost receipt after expiry but blocks the next write", () => {
  const { log } = fixture();
  let now = 0;
  const session = new Rehearsal(log, () => now);
  session.command("approve");
  session.command("run lost");
  now = 601_000;
  expect(session.command("retry")).toContain("approval_expired");
  expect(session.snapshot()).toMatchObject({ stock: 40, draft: null });
  expect(log.read().states.get("hold")).toBe("committed");
  session.command("undo");
  expect(session.snapshot().stock).toBe(50);
});

it("returns an expired unsent attempt to review and rechecks stock before sending once", () => {
  const { log } = fixture();
  let now = 1000;
  const buyer = new Rehearsal(log, () => now);
  buyer.command("approve");
  buyer.command("run before");
  now += 601_000;
  expect(buyer.command("retry")).toContain("approval_expired");
  expect(buyer.snapshot().holds).toHaveLength(0);
  expect(buyer.command("approve")).toContain("approved");
  expect(buyer.command("run")).toContain("Prepared");
  expect(buyer.snapshot().holds).toHaveLength(1);
  expect(log.read().events.filter(e => e.step.startsWith("stock") && e.state === "committed")).toHaveLength(2);
});

it.each(["write", "sync"])("keeps approval unusable after the decision record fails at %s", mode => {
  const dir = mkdtempSync(join(tmpdir(), "relay-approval-"));
  dirs.push(dir);
  let count = 0;
  const failSecond = () => { if (++count === 2) throw new Error("disk full"); };
  const log = new RunLog(join(dir, "events"), (fd, text) => {
    if (mode === "write") failSecond();
    writeFileSync(fd, text);
  }, fd => {
    if (mode === "sync") failSecond();
    fsyncSync(fd);
  });
  const session = new Rehearsal(log);
  expect(() => session.command("approve")).toThrow();
  expect(session.command("run")).toMatch(/audit/i);
  expect(session.snapshot()).toMatchObject({ stock: 50, holds: [], draft: null });
  expect(session.command("audit")).toContain(mode === "sync" ? "committed" : "sending");
  expect(session.command("run")).toMatch(/Approval required/);
  session.command("approve");
  expect(session.command("run")).toContain("Prepared");
});

it.each(["write", "sync"])("reconciles a hold when its confirmation fails at %s", failure => {
  const dir = mkdtempSync(join(tmpdir(), "relay-hold-"));
  dirs.push(dir);
  let failed = false;
  let confirming = false;
  function interrupt() {
    if (!failed && confirming) {
      failed = true;
      throw new Error("hold interrupted");
    }
  }
  const log = new RunLog(join(dir, "events"), (fd, text) => {
    const last = JSON.parse(text.trimEnd().split("\n").at(-1)!);
    confirming = last.step === "hold" && last.state === "committed";
    if (failure === "write") interrupt();
    writeFileSync(fd, text);
  }, fd => {
    if (failure === "sync") interrupt();
    fsyncSync(fd);
  });
  const session = new Rehearsal(log);
  session.command("approve");
  expect(() => session.command("run")).toThrow();
  expect(failed).toBe(true);
  expect(session.snapshot().stock).toBe(40);
  expect(session.command("run")).toMatch(/ambiguous.*retry.*H42/i);
  expect(session.command("retry")).toContain("Found H42");
  expect(session.command("retry")).not.toContain("Prepared");
  expect(session.snapshot().holds).toHaveLength(1);
  expect(session.snapshot()).toMatchObject({ stock: 40, draft: { id: "D42" } });
  expect(log.read().events.filter(e => e.step === "hold" && e.state === "committed")).toHaveLength(1);
  expect(session.command("undo")).toContain("Released H42");
  expect(session.snapshot().stock).toBe(50);
});
