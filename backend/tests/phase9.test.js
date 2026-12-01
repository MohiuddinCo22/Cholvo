import test from "node:test";
import assert from "node:assert/strict";
import { parseCreateOrder, parseMerchantDecision } from "../functions/_shared/orders/validation.js";
import { createOrder, getOrder, listCustomerOrders, listMerchantOrders, listOrderEvents, decideMerchantOrder, cancelOrder } from "../functions/_shared/orders/service.js";

function harness(seed = {}) {
  const docs = new Map(Object.entries(seed));
  const writes = [];
  const tx = {
    hasWritten: false,
    async get(path) {
      if (this.hasWritten) throw new Error(`transaction read after write: ${path}`);
      return docs.has(path) ? structuredClone(docs.get(path)) : null;
    },
    create(path, data) { assert.equal(docs.has(path), false, `duplicate ${path}`); this.hasWritten = true; docs.set(path, structuredClone(data)); writes.push(["create", path]); },
    update(path, patch) { assert.equal(docs.has(path), true, `missing ${path}`); this.hasWritten = true; docs.set(path, { ...docs.get(path), ...structuredClone(patch) }); writes.push(["update", path]); },
    delete(path) { this.hasWritten = true; docs.delete(path); writes.push(["delete", path]); }
  };
  const resetTx = () => { tx.hasWritten = false; };
  return {
    docs, writes,
    getDocument: async path => docs.has(path) ? structuredClone(docs.get(path)) : null,
    runTransaction: async (_env, callback) => { resetTx(); return callback(tx); },
    runIdempotent: async (_env, _config, callback) => { resetTx(); return callback(tx); },
    listCollection: async (path, query) => [...docs.entries()].filter(([key]) => key.startsWith(`${path}/`)).map(([, value]) => structuredClone(value)).filter(row => (query.filters || []).every(f => row[f.field] === f.value))
  };
}
const customer = { uid: "customer-user-0001", role: "customer", permissions: [] };
const ownerA = { uid: "owner-user-0001", role: "merchant", permissions: [] };
const ownerB = { uid: "owner-user-0002", role: "merchant", permissions: [] };
const idem = { key: "phase9-order-key-0001", requestHash: "b".repeat(64) };
const address = { recipientName: "Test Customer", phone: "+8801700000000", addressLine: "Road 1, Chattogram", cityId: "city-0000001" };
const orderInput = { items: [{ productId: "product-000001", quantity: 2 }], deliveryAddress: address, paymentMethod: "cod" };
const seed = {
  "merchants/merchant-00001": { merchantId: "merchant-00001", ownerUid: ownerA.uid, status: "active" },
  "branches/branch-000001": { branchId: "branch-000001", merchantId: "merchant-00001", active: true },
  "products/product-000001": { productId: "product-000001", merchantId: "merchant-00001", branchId: "branch-000001", name: "Rice", price: 50, currencyCode: "BDT", status: "active", isAvailable: true },
  "inventory/branch-000001_product-000001_base": { stockId: "branch-000001_product-000001_base", merchantId: "merchant-00001", branchId: "branch-000001", productId: "product-000001", onHand: 10, reserved: 1, available: 9 }
};

test("order validation merges duplicate lines and rejects client price tampering", () => {
  const parsed = parseCreateOrder({ ...orderInput, items: [{ productId: "product-000001", quantity: 1 }, { productId: "product-000001", quantity: 2 }] });
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].quantity, 3);
  assert.throws(() => parseCreateOrder({ ...orderInput, items: [{ productId: "product-000001", quantity: 1, price: 1 }] }), e => e.code === "FIELD_NOT_ALLOWED");
  assert.throws(() => parseCreateOrder({ ...orderInput, items: [{ productId: "product-000001", quantity: 0 }] }), e => e.code === "INVALID_QUANTITY");
});

test("merchant decision validation requires rejection reason", () => {
  assert.equal(parseMerchantDecision({ decision: "accept" }).decision, "accept");
  assert.throws(() => parseMerchantDecision({ decision: "reject" }), e => e.code === "REJECTION_REASON_REQUIRED");
});

test("create order uses server catalog price, splits merchant orders and reserves stock", async () => {
  const h = harness(seed);
  const result = await createOrder({}, customer, orderInput, idem, h);
  assert.equal(result.status, 201);
  assert.equal(result.body.order.pricing.subtotal, 100);
  assert.equal(result.body.order.pricing.deliveryFee, null);
  assert.equal(result.body.order.merchantOrders.length, 1);
  assert.equal(h.docs.get("inventory/branch-000001_product-000001_base").reserved, 3);
  assert.equal(h.docs.get("inventory/branch-000001_product-000001_base").available, 7);
  assert.ok(h.writes.some(([, path]) => path.startsWith("orderEvents/")));
  assert.ok(h.writes.some(([, path]) => path.startsWith("adminAuditLogs/")));
});

test("create order requires idempotency and active product, merchant and branch", async () => {
  const h = harness(seed);
  await assert.rejects(createOrder({}, customer, orderInput, null, h), e => e.code === "IDEMPOTENCY_REQUIRED");
  const inactive = harness({ ...seed, "products/product-000001": { ...seed["products/product-000001"], isAvailable: false } });
  await assert.rejects(createOrder({}, customer, orderInput, idem, inactive), e => e.code === "PRODUCT_UNAVAILABLE");
});

test("create order rejects insufficient stock and mixed currency", async () => {
  const low = harness({ ...seed, "inventory/branch-000001_product-000001_base": { ...seed["inventory/branch-000001_product-000001_base"], available: 1 } });
  await assert.rejects(createOrder({}, customer, orderInput, idem, low), e => e.code === "INSUFFICIENT_STOCK");
  const mixedSeed = { ...seed,
    "merchants/merchant-00002": { merchantId: "merchant-00002", ownerUid: ownerB.uid, status: "active" },
    "branches/branch-000002": { branchId: "branch-000002", merchantId: "merchant-00002", active: true },
    "products/product-000002": { productId: "product-000002", merchantId: "merchant-00002", branchId: "branch-000002", name: "Tea", price: 10, currencyCode: "USD", status: "active", isAvailable: true }
  };
  await assert.rejects(createOrder({}, customer, { ...orderInput, items: [...orderInput.items, { productId: "product-000002", quantity: 1 }] }, idem, harness(mixedSeed)), e => e.code === "MIXED_CURRENCY_ORDER");
});

test("multi-vendor order groups items by merchant and accepts each merchant separately", async () => {
  const multi = { ...seed,
    "merchants/merchant-00002": { merchantId: "merchant-00002", ownerUid: ownerB.uid, status: "active" },
    "branches/branch-000002": { branchId: "branch-000002", merchantId: "merchant-00002", active: true },
    "products/product-000002": { productId: "product-000002", merchantId: "merchant-00002", branchId: "branch-000002", name: "Tea", price: 20, currencyCode: "BDT", status: "active", isAvailable: true }
  };
  const h = harness(multi);
  const result = await createOrder({}, customer, { ...orderInput, items: [...orderInput.items, { productId: "product-000002", quantity: 1 }] }, idem, h);
  assert.equal(result.body.order.merchantOrders.length, 2);
  const first = result.body.order.merchantOrders[0];
  const second = result.body.order.merchantOrders[1];
  const accepted = await decideMerchantOrder({}, first.merchantId === "merchant-00001" ? ownerA : ownerB, first.merchantOrderId, { decision: "accept" }, h);
  assert.equal(accepted.orderStatus, "pending_merchant_confirmation");
  const firstDeliveryId = `auto_${first.merchantOrderId}`;
  assert.equal(h.docs.get(`deliveries/${firstDeliveryId}`).status, "queued");
  assert.equal(h.docs.get(`dispatchJobs/${firstDeliveryId}`).state, "needs_candidate");
  assert.equal(h.docs.get(`dispatchJobs/${firstDeliveryId}`).reason, "initial_dispatch");
  const lastOwner = second.merchantId === "merchant-00001" ? ownerA : ownerB;
  const acceptedLast = await decideMerchantOrder({}, lastOwner, second.merchantOrderId, { decision: "accept" }, h);
  assert.equal(acceptedLast.orderStatus, "confirmed");
  const secondDeliveryId = `auto_${second.merchantOrderId}`;
  assert.equal(h.docs.get(`deliveries/${secondDeliveryId}`).status, "queued", "each accepted merchant suborder gets its own dispatchable delivery");
  assert.equal(h.docs.get(`dispatchJobs/${secondDeliveryId}`).state, "needs_candidate");
});

test("merchant cannot decide another merchant order", async () => {
  const h = harness(seed);
  const created = await createOrder({}, customer, orderInput, idem, h);
  await assert.rejects(decideMerchantOrder({}, ownerB, created.body.order.merchantOrderIds[0], { decision: "accept" }, h), e => e.status === 403 || e.status === 404);
});

test("customer can only read own order and list is customer scoped", async () => {
  const h = harness(seed);
  const created = await createOrder({}, customer, orderInput, idem, h);
  const orderId = created.body.order.orderId;
  assert.equal((await getOrder({}, customer, orderId, h)).order.orderId, orderId);
  await assert.rejects(getOrder({}, { uid: "intruder-user-0001", role: "customer" }, orderId, h), e => e.status === 403);
  assert.equal((await listCustomerOrders({}, customer, h)).orders.length, 1);
});

test("merchant order list enforces owner/staff scope", async () => {
  const h = harness(seed);
  const created = await createOrder({}, customer, orderInput, idem, h);
  const merchantId = created.body.order.merchantOrders[0].merchantId;
  assert.equal((await listMerchantOrders({}, ownerA, merchantId, h)).merchantOrders.length, 1);
  await assert.rejects(listMerchantOrders({}, ownerB, merchantId, h), e => e.status === 403);
});

test("customer cancellation releases stock reservations and closes merchant suborders", async () => {
  const h = harness(seed);
  const created = await createOrder({}, customer, orderInput, idem, h);
  const orderId = created.body.order.orderId;
  const result = await cancelOrder({}, customer, orderId, { reason: "Changed mind" }, h);
  assert.equal(result.status, "cancelled");
  assert.equal(h.docs.get("inventory/branch-000001_product-000001_base").reserved, 1);
  assert.equal(h.docs.get("inventory/branch-000001_product-000001_base").available, 9);
  assert.equal(h.docs.get(`orders/${orderId}`).status, "cancelled");
  assert.equal(h.docs.get(`merchantOrders/${created.body.order.merchantOrderIds[0]}`).status, "cancelled");
});

test("cancellation is rejected after merchant confirmation", async () => {
  const h = harness(seed);
  const created = await createOrder({}, customer, orderInput, idem, h);
  const merchantOrder = created.body.order.merchantOrders[0];
  await decideMerchantOrder({}, ownerA, merchantOrder.merchantOrderId, { decision: "accept" }, h);
  await assert.rejects(cancelOrder({}, customer, created.body.order.orderId, {}, h), e => e.code === "ORDER_NOT_CANCELLABLE");
});

test("merchant rejection cancels sibling merchant orders and releases all reserved stock", async () => {
  const multi = { ...seed,
    "merchants/merchant-00002": { merchantId: "merchant-00002", ownerUid: ownerB.uid, status: "active" },
    "branches/branch-000002": { branchId: "branch-000002", merchantId: "merchant-00002", active: true },
    "products/product-000002": { productId: "product-000002", merchantId: "merchant-00002", branchId: "branch-000002", name: "Tea", price: 20, currencyCode: "BDT", status: "active", isAvailable: true },
    "inventory/branch-000002_product-000002_base": { stockId: "branch-000002_product-000002_base", merchantId: "merchant-00002", branchId: "branch-000002", productId: "product-000002", onHand: 5, reserved: 0, available: 5 }
  };
  const h = harness(multi);
  const created = await createOrder({}, customer, { ...orderInput, items: [...orderInput.items, { productId: "product-000002", quantity: 2 }] }, idem, h);
  const merchantOrder = created.body.order.merchantOrders.find(row => row.merchantId === "merchant-00001");
  const siblingOrder = created.body.order.merchantOrders.find(row => row.merchantId === "merchant-00002");
  await decideMerchantOrder({}, ownerB, siblingOrder.merchantOrderId, { decision: "accept" }, h);
  const result = await decideMerchantOrder({}, ownerA, merchantOrder.merchantOrderId, { decision: "reject", reason: "Out of stock" }, h);
  assert.equal(result.orderStatus, "merchant_rejected");
  assert.equal(h.docs.get(`orders/${created.body.order.orderId}`).reservedStock.length, 0);
  assert.equal(h.docs.get("inventory/branch-000001_product-000001_base").reserved, 1);
  assert.equal(h.docs.get("inventory/branch-000002_product-000002_base").reserved, 0);
  const sibling = created.body.order.merchantOrders.find(row => row.merchantId === "merchant-00002");
  assert.equal(h.docs.get(`merchantOrders/${sibling.merchantOrderId}`).status, "cancelled");
});

test("order type validation prevents mixing physical and food products", async () => {
  const mixed = { ...seed,
    "products/product-000002": { productId: "product-000002", merchantId: "merchant-00001", branchId: "branch-000001", name: "Burger", price: 120, currencyCode: "BDT", productType: "food", status: "active", isAvailable: true }
  };
  await assert.rejects(createOrder({}, customer, { ...orderInput, items: [...orderInput.items, { productId: "product-000002", quantity: 1 }] }, idem, harness(mixed)), e => e.code === "MIXED_ORDER_TYPES");
});

test("staff with read-only order permission cannot accept or reject orders", async () => {
  const staff = { uid: "staff-user-0001", role: "merchant_staff", permissions: [] };
  const h = harness({ ...seed, "merchantStaff/merchant-00001_staff-user-0001": { merchantId: "merchant-00001", uid: staff.uid, active: true, permissions: ["orders.read"] } });
  const created = await createOrder({}, customer, orderInput, idem, h);
  const merchantOrderId = created.body.order.merchantOrderIds[0];
  assert.equal((await listMerchantOrders({}, staff, "merchant-00001", h)).merchantOrders.length, 1);
  await assert.rejects(decideMerchantOrder({}, staff, merchantOrderId, { decision: "accept" }, h), e => e.status === 403);
});

test("order event history is visible only to the owning customer", async () => {
  const h = harness(seed);
  const created = await createOrder({}, customer, orderInput, idem, h);
  const orderId = created.body.order.orderId;
  const events = await listOrderEvents({}, customer, orderId, h);
  assert.equal(events.events.length, 1);
  await assert.rejects(listOrderEvents({}, { uid: "intruder-user-0001", role: "customer" }, orderId, h), e => e.status === 403);
});

test("order uses variant price snapshot instead of parent product price", async () => {
  const variantSeed = { ...seed,
    "productVariants/variant-000001": { variantId: "variant-000001", productId: "product-000001", merchantId: "merchant-00001", name: "5kg pack", sku: "RICE-5", price: 450, currencyCode: "BDT", active: true },
    "inventory/branch-000001_product-000001_variant-000001": { stockId: "branch-000001_product-000001_variant-000001", merchantId: "merchant-00001", branchId: "branch-000001", productId: "product-000001", variantId: "variant-000001", onHand: 5, reserved: 0, available: 5 }
  };
  const h = harness(variantSeed);
  const result = await createOrder({}, customer, { ...orderInput, items: [{ productId: "product-000001", variantId: "variant-000001", quantity: 2 }] }, idem, h);
  assert.equal(result.body.order.pricing.subtotal, 900);
  assert.equal(result.body.order.items[0].unitPrice, 450);
  assert.equal(h.docs.get("inventory/branch-000001_product-000001_variant-000001").reserved, 2);
});
