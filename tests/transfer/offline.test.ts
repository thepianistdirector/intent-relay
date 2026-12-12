import { Provider } from "../../src/transfer/providers.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { Order } from "../../src/transfer/order.js";
import { prepare } from "../../src/transfer/packet.js";
import { offlinePage } from "../../src/transfer/offline.js";

it("renders only selected terms and never offers a price edit on an uncertain receipt", () => {
  const dir = mkdtempSync(join(tmpdir(), "offline-"));
  const order = Order.create(dir);
  try {
    order.approve(order.inspect().digest);
    order.advance("lost");
    order.quote(1450);
    const limited = offlinePage(prepare(order.inspect()));
    expect(limited).toContain("H42");
    expect(limited).not.toMatch(/North|14\.50|1450|1200|sha256:|proposal.json|<form/);
    expect(limited).toContain("default-src 'none'");
    const unclear = offlinePage(prepare(order.inspect(), "terms"));
    expect(unclear).not.toContain("<form");
    expect(unclear).toContain("Do not resend");
    order.advance();
    const reviewed = offlinePage(prepare(order.inspect(), "terms"));
    expect(reviewed).toContain("North");
    expect(reviewed).toContain("$25.00");
    expect(reviewed).toContain("proposal.json");
    expect(reviewed).toContain("<form");
    order.simulateCut();
    const incident = offlinePage(prepare(order.inspect(), "terms"));
    expect(incident).not.toContain("<form");
    expect(incident).toContain("C42 remains irreversible");
  } finally { order.close(); rmSync(dir, { recursive: true }); }
});

it("shows an outside release as an intervention without inventing workshop work", () => {
  const dir = mkdtempSync(join(tmpdir(), "offline-outside-"));
  const buyer = Order.create(dir);
  const inventory = new Provider(dir, "H42");
  try {
    buyer.approve(buyer.inspect().digest);
    buyer.advance();
    inventory.record(buyer.inspect().id, "requested");
    const page = offlinePage(prepare(buyer.inspect(), "terms"));
    expect(page).toMatch(/Outside release/);
    expect(page).not.toMatch(/C42|Workshop cut|<form/);
  } finally { inventory.close(); buyer.close(); rmSync(dir, { recursive: true }); }
});
