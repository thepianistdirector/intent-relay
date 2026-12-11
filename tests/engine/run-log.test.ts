import { mkdtempSync, readFileSync, writeFileSync, appendFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, expect, it } from "vitest";
import { RunLog } from "../../src/engine/run-log.js";
import { InvalidTransition } from "../../src/engine/state.js";

const dir = mkdtempSync(join(tmpdir(), "relay-test-"));
const path = join(dir, "run.jsonl");
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const sending = { step: "hold", state: "sending", evidence: null } as const;
afterEach(() => {
  rmSync(path, { force: true });
});

it("rebuilds independent steps in order and refuses to publish an illegal move", () => {
  const log = new RunLog(path);
  log.append(sending);
  log.append({ ...sending, state: "ambiguous" });
  expect(() => log.append({ ...sending, state: "committed" })).toThrow(InvalidTransition);
  log.append({ step: "hold", state: "committed", evidence: { kind: "reconcile", result: "applied", ref: "H42" } });
  const live = log.append({ ...sending, step: "draft", state: "failed" });
  expect(new RunLog(path).read()).toEqual(live);
  expect([...live.states]).toEqual([["hold", "committed"], ["draft", "failed"]]);
  expect(live.events).toHaveLength(4);
});

it("leaves the previous log intact after a torn temp write", () => {
  const log = new RunLog(path);
  const previous = log.append(sending);
  const before = readFileSync(path, "utf8");
  const interrupted = new RunLog(path, fd => {
    writeFileSync(fd, '{"step":');
    throw new Error("interrupted");
  });
  expect(() => interrupted.append({ ...sending, state: "ambiguous" })).toThrow("interrupted");
  expect(readFileSync(path, "utf8")).toBe(before);
  expect(new RunLog(path).read()).toEqual(previous);
  expect(log.append({ ...sending, state: "ambiguous" }).events).toHaveLength(2);
});

it("fails closed on corruption or omitted evidence in a published record", () => {
  const log = new RunLog(path);
  log.append(sending);
  appendFileSync(path, '{"step":"hold","state":"committed"}\n');
  expect(() => log.read()).toThrow();
  writeFileSync(path, '{"step":');
  expect(() => log.append(sending)).toThrow();
});

it("does not publish a short write even if the writer returns normally", () => {
  const log = new RunLog(path, fd => writeFileSync(fd, "{"));
  expect(() => log.append(sending)).toThrow(/short write/);
  expect(log.read().events).toEqual([]);
});
