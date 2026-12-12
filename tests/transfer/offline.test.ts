import { chromium } from "playwright-core";
import { Provider } from "../../src/transfer/providers.js";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { Order } from "../../src/transfer/order.js";
import { acceptProposal, compareProposal, prepare } from "../../src/transfer/packet.js";
import { offlinePage, saveReview } from "../../src/transfer/offline.js";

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

it("downloads the offline $120 to $145 correction and reimports it without external requests", async () => {
  const dir = mkdtempSync(join(tmpdir(), "relay-browser-"));
  const order = Order.create(dir);
  try {
    order.approve(order.inspect().digest);
    order.advance("lost");
    order.quote(1450);
    const status = join(dir, "status");
    const terms = join(dir, "terms");
    saveReview(status, prepare(order.inspect()));
    order.advance();
    saveReview(terms, prepare(order.inspect(), "terms"));

    const binary = ["/usr/bin/google-chrome", "/usr/bin/chromium"].find(file => existsSync(file));
    const browser = await chromium.launch(binary ? { executablePath: binary } : { channel: "chrome" });
    try {
      const page = await browser.newPage({ offline: true, acceptDownloads: true });
      const errors: string[] = [];
      const requests: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      page.on("request", request => {
        if (/^(https?|wss?):/.test(request.url())) requests.push(request.method());
      });
      page.on("websocket", () => requests.push("websocket"));
      // Use the exact bytes exported to disk without granting local file access.
      await page.setContent(readFileSync(join(status, "review.html"), "utf8"));
      expect(await page.locator("form").count()).toBe(0);
      expect(await page.innerText("main")).not.toMatch(/North|14\.50/);
      await page.setContent(readFileSync(join(terms, "review.html"), "utf8"));
      await page.fill("#limit", "12.00");
      expect(await page.isDisabled("button")).toBe(true);
      await page.fill("#limit", "14.50");
      expect(await page.innerText("#total")).toBe("$145.00");
      const [download] = await Promise.all([page.waitForEvent("download"), page.click("button")]);
      expect(download.suggestedFilename()).toBe("proposal.json");
      const reply = join(dir, "reply.json");
      await download.saveAs(reply);
      const edit: unknown = JSON.parse(readFileSync(reply, "utf8"));
      const diff = compareProposal(order.inspect(), edit);
      expect(diff.text).toContain("$120.00 → $145.00");
      acceptProposal(order, edit, diff.digest);
      expect(() => order.advance()).toThrow(/approval/);
      expect(order.history().drafts).toHaveLength(0);
      order.approve(order.inspect().digest);
      order.advance();
      order.advance();
      expect(order.history().holds).toHaveLength(1);
      expect(order.history().drafts).toHaveLength(1);
      expect(errors).toEqual([]);
      expect(requests).toEqual([]);
      process.stdout.write(`Chromium ${browser.version()} offline download and re-import · $120 to $145 · ` +
        "0 external requests · 0 drafts before approval · 1 hold and 1 draft after retry\n");
    } finally { await browser.close(); }
  } finally { order.close(); rmSync(dir, { recursive: true }); }
}, 60_000);
