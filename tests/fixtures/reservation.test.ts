import { expect, it } from "vitest";
import { InventoryService, ReservationService } from "../../src/fixtures/index.js";

function fixture() {
  const inventory = new InventoryService({ a: 50, b: 12 });
  return { inventory, reservations: new ReservationService(inventory) };
}

it("finds a lost receipt and deduplicates delivery even with the original version", () => {
  const { inventory, reservations } = fixture();
  expect(reservations.findByKey("H42")).toBeUndefined();
  expect(() => {
    reservations.hold("a", 10, "H42", 1);
    throw new Error("lost reply");
  }).toThrow("lost reply");
  const receipt = reservations.findByKey("H42");
  expect(receipt).toMatchObject({ sku: "a", qty: 10, released: false });
  expect(reservations.hold("a", 10, "H42", 1)).toEqual(receipt);
  expect(inventory.getStock("a")).toEqual({ stock: 40, version: 2 });
  expect(reservations.snapshot()).toEqual([receipt]);
  expect(reservations.hold("a", 10, "H42")).toEqual(receipt);
  expect(reservations.snapshot()).toEqual([receipt]);
  expect(inventory.getStock("a")).toEqual({ stock: 40, version: 2 });
});

it("releases once and never reopens the same key", () => {
  const { inventory, reservations } = fixture();
  const { id } = reservations.hold("a", 10, "H42");
  inventory.adjust("a", 2, 2);
  reservations.release(id);
  reservations.release(id);
  expect(reservations.hold("a", 10, "H42").released).toBe(true);
  expect(inventory.getStock("a")).toEqual({ stock: 52, version: 4 });
  expect(() => reservations.release("absent")).toThrow(/unknown/);
});

it("rejects conflicts, invalid quantities, insufficient stock and stale writes atomically", () => {
  const { inventory, reservations } = fixture();
  for (const qty of [-1, 0, 1.5, 51, NaN]) expect(() => reservations.hold("a", qty, "key")).toThrow();
  expect(() => reservations.hold("a", 1, " ")).toThrow();
  expect(() => reservations.hold("a", 1, "key", 0)).toThrow(/stale/);
  expect(reservations.snapshot()).toEqual([]);
  reservations.hold("a", 1, "key");
  expect(() => reservations.hold("a", 2, "key")).toThrow(/conflict/);
  expect(() => reservations.hold("b", 1, "key")).toThrow(/conflict/);
  expect(inventory.getStock("a")).toEqual({ stock: 49, version: 2 });
  expect(inventory.getStock("b").stock).toBe(12);
});
