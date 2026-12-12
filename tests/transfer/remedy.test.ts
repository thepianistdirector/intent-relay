import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { Order } from "../../src/transfer/order.js";
import { advise, operate, suggestLimit } from "../../src/transfer/assistant.js";
import { prepare } from "../../src/transfer/packet.js";

it("keeps an accepted workshop cut visible across cancellation, takeover and partial recovery", () => {
  const dir = mkdtempSync(join(tmpdir(), "relay-remedy-"));
  let order = new Order(dir);
  try {
    expect(() => order.simulateCut()).toThrow();
    order.approve(order.inspect().digest);
    order.advance("lost");
    expect(() => order.simulateCut()).toThrow();
    order.advance();
    const old = order.inspect().digest;
    order.simulateCut();
    expect(order.inspect().decision).toBe("operator");
    expect(order.inspect().summary).toContain("C42");
    expect(() => order.requestRelease(old)).toThrow(/stale/i);
    expect(() => order.simulateRelease()).toThrow();
    expect(() => order.advance()).toThrow();
    expect(() => order.edit({ limit: 1500 })).toThrow();
    const review = order.inspect();
    expect(review.summary).toContain("inventory:release");
    order.requestRelease(review.digest);
    expect(() => order.requestRelease(review.digest)).toThrow();
    order.close();

    order = new Order(dir);
    const exported = prepare(order.inspect());
    expect(exported.markdown).toContain("unconfirmed");
    expect(exported.markdown).toContain("irreversible");
    expect(exported.markdown).not.toContain("North");
    expect(advise(exported.data, "did we undo this?").text).toContain("unconfirmed");
    expect(() => suggestLimit(exported.data, {})).toThrow();
    expect(order.history().drafts).toHaveLength(0);
    order.simulateRelease();
    expect(() => order.simulateRelease()).toThrow();
    const end = order.inspect();
    expect(end.summary).toContain("H42 release confirmed");
    expect(end.summary).toContain("C42 remains irreversible");
    expect(operate(end, "commitments.inspect")).toMatchObject({ remedy: "released" });
    expect(prepare(end, "terms").proposal).toBeNull();
    expect(order.audit().filter(s => s.includes("R42 confirmed"))).toHaveLength(1);
    expect(() => order.advance()).toThrow();
  } finally { order.close(); rmSync(dir, { recursive: true }); }
});
