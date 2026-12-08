import { describe, expect, it } from "vitest";
import {
  createSyntheticSupplierSuite,
  ProviderFaultError,
} from "../src/fixtures/index.js";

describe("W2-T1 synthetic inventory-to-draft-order fixture services", () => {
  it("completes the full inventory -> reservation -> draft order workflow cleanly", () => {
    const suite = createSyntheticSupplierSuite({
      initialInventory: [{ sku: "SKU-42", warehouseId: "WH-1", available: 25 }],
    });

    const before = suite.inventory.checkStock("SKU-42", "WH-1");
    expect(before.available).toBe(25);
    expect(before.reserved).toBe(0);
    expect(before.version).toBe(1);

    const hold = suite.reservation.holdUnits({
      idempotencyKey: "res-key-1",
      sku: "SKU-42",
      warehouseId: "WH-1",
      quantity: 10,
      expectedVersion: before.version,
    });
    expect(hold.status).toBe("active");

    const afterHold = suite.inventory.checkStock("SKU-42", "WH-1");
    expect(afterHold.available).toBe(15);
    expect(afterHold.reserved).toBe(10);
    expect(afterHold.version).toBe(2);

    const order = suite.draftOrders.createDraftOrder({
      idempotencyKey: "ord-key-1",
      supplierId: "SUP-9",
      sku: "SKU-42",
      quantity: 10,
      reservationId: hold.reservationId,
    });
    expect(order.status).toBe("DRAFT");
    expect(order.reservationId).toBe(hold.reservationId);
  });

  it("can fail before applying an effect without mutating service state", () => {
    const suite = createSyntheticSupplierSuite({
      initialInventory: [{ sku: "SKU-42", warehouseId: "WH-1", available: 20 }],
    });

    suite.inventory.injectNextFault("checkStock", "fail_before_apply");
    expect(() => suite.inventory.checkStock("SKU-42", "WH-1")).toThrow(ProviderFaultError);

    suite.reservation.injectNextFault("holdUnits", "fail_before_apply");
    expect(() =>
      suite.reservation.holdUnits({
        idempotencyKey: "res-before-1",
        sku: "SKU-42",
        warehouseId: "WH-1",
        quantity: 5,
      }),
    ).toThrow(ProviderFaultError);

    expect(suite.inventory.checkStock("SKU-42", "WH-1").available).toBe(20);
    expect(suite.reservation.reconcileByKey("res-before-1")).toBeNull();

    const hold = suite.reservation.holdUnits({
      idempotencyKey: "res-ok-1",
      sku: "SKU-42",
      warehouseId: "WH-1",
      quantity: 5,
    });
    suite.draftOrders.injectNextFault("createDraftOrder", "fail_before_apply");
    expect(() =>
      suite.draftOrders.createDraftOrder({
        idempotencyKey: "ord-before-1",
        supplierId: "SUP-9",
        sku: "SKU-42",
        quantity: 5,
        reservationId: hold.reservationId,
      }),
    ).toThrow(ProviderFaultError);
    expect(suite.draftOrders.reconcileByKey("ord-before-1")).toBeNull();
  });

  it("can fail after applying an effect so provider state changed despite caller error", () => {
    const suite = createSyntheticSupplierSuite({
      initialInventory: [{ sku: "SKU-42", warehouseId: "WH-1", available: 20 }],
    });

    suite.inventory.injectNextFault("checkStock", "fail_after_apply");
    expect(() => suite.inventory.checkStock("SKU-42", "WH-1")).toThrow(ProviderFaultError);

    suite.reservation.injectNextFault("holdUnits", "fail_after_apply");
    expect(() =>
      suite.reservation.holdUnits({
        idempotencyKey: "res-after-1",
        sku: "SKU-42",
        warehouseId: "WH-1",
        quantity: 6,
      }),
    ).toThrow(ProviderFaultError);

    // Effect actually landed on provider and is discoverable via reconciliation
    expect(suite.inventory.checkStock("SKU-42", "WH-1").available).toBe(14);
    const reconciledHold = suite.reservation.reconcileByKey("res-after-1");
    expect(reconciledHold).not.toBeNull();
    expect(reconciledHold?.quantity).toBe(6);

    // Replaying with the same idempotency key does NOT double-reserve stock
    const replayedHold = suite.reservation.holdUnits({
      idempotencyKey: "res-after-1",
      sku: "SKU-42",
      warehouseId: "WH-1",
      quantity: 6,
    });
    expect(replayedHold.reservationId).toBe(reconciledHold?.reservationId);
    expect(suite.inventory.checkStock("SKU-42", "WH-1").available).toBe(14);

    // Draft order can also fail after apply and be reconciled without duplication
    suite.draftOrders.injectNextFault("createDraftOrder", "fail_after_apply");
    expect(() =>
      suite.draftOrders.createDraftOrder({
        idempotencyKey: "ord-after-1",
        supplierId: "SUP-9",
        sku: "SKU-42",
        quantity: 6,
        reservationId: replayedHold.reservationId,
      }),
    ).toThrow(ProviderFaultError);
    const reconciledOrder = suite.draftOrders.reconcileByKey("ord-after-1");
    expect(reconciledOrder).not.toBeNull();
    expect(reconciledOrder?.status).toBe("DRAFT");
  });

  it("supports compensation (release hold & void draft) and rejects stale inventory versions", () => {
    const suite = createSyntheticSupplierSuite({
      initialInventory: [{ sku: "SKU-42", warehouseId: "WH-1", available: 10 }],
    });

    const snap = suite.inventory.checkStock("SKU-42", "WH-1");
    // External drift occurs before reservation commit
    suite.inventory.mutateExternalStock("SKU-42", "WH-1", -2);
    expect(() =>
      suite.reservation.holdUnits({
        idempotencyKey: "res-stale-1",
        sku: "SKU-42",
        warehouseId: "WH-1",
        quantity: 4,
        expectedVersion: snap.version,
      }),
    ).toThrow(/version/i);

    const freshSnap = suite.inventory.checkStock("SKU-42", "WH-1");
    const hold = suite.reservation.holdUnits({
      idempotencyKey: "res-fresh-1",
      sku: "SKU-42",
      warehouseId: "WH-1",
      quantity: 4,
      expectedVersion: freshSnap.version,
    });
    const order = suite.draftOrders.createDraftOrder({
      idempotencyKey: "ord-fresh-1",
      supplierId: "SUP-9",
      sku: "SKU-42",
      quantity: 4,
      reservationId: hold.reservationId,
    });

    const voided = suite.draftOrders.voidDraftOrder(order.orderId);
    expect(voided.status).toBe("VOIDED");
    const released = suite.reservation.releaseHold(hold.reservationId);
    expect(released.status).toBe("released");
    expect(suite.inventory.checkStock("SKU-42", "WH-1").available).toBe(8);
  });
});
