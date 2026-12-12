import { expect, it } from "vitest";
import { InventoryService } from "../../src/fixtures/inventory.js";

it("updates only the requested version and returns independent snapshots", () => {
  const inventory = new InventoryService({ a: 50, b: 9 });
  const before = inventory.snapshot();
  expect(inventory.adjust("a", -10, 1)).toEqual({ stock: 40, version: 2 });
  expect(() => inventory.adjust("a", 5, 1)).toThrow(/stale/);
  expect(inventory.getStock("a")).toEqual({ stock: 40, version: 2 });
  expect(inventory.getStock("b")).toEqual({ stock: 9, version: 1 });
  expect(before).toEqual(new InventoryService({ a: 50, b: 9 }).snapshot());
});

it("preserves stock and version on invalid writes", () => {
  const inventory = new InventoryService({ a: 5 });
  expect(() => inventory.getStock("absent")).toThrow(/unknown/);
  for (const delta of [-6, 1.1, Infinity, NaN, Number.MAX_SAFE_INTEGER]) {
    expect(() => inventory.adjust("a", delta, 1)).toThrow();
  }
  expect(inventory.getStock("a")).toEqual({ stock: 5, version: 1 });
  expect(() => new InventoryService({ a: -1 })).toThrow();
});
