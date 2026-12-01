import test from "node:test";
import assert from "node:assert/strict";
import { FakeFirestore, opts } from "./helpers/fake-firestore.js";
import { createCustomerFoodOrder, cancelCustomerFoodOrder, listOwnedLegacyFoodOrders, parseCustomerFoodOrder, calculateLegacyFoodDeliveryFee } from "../functions/_shared/compat/customer-food-orders.js";

const env = {};
const customer = { uid: "customer-user-0001", role: "customer" };
const merchantUid = "merchant-user-0001";
const menuId = "menu-item-000001";
const baseBody = { restaurantId: merchantUid, address: "Road 5, Chattogram", items: [{ menuItemId: menuId, qty: 2 }], deliveryFee: 140, distanceKm: 3.2, note: "Less spicy" };
const world = () => new FakeFirestore()
  .seed(`customers/${customer.uid}`, { name: "Rahim", phone: "+8801711111111" })
  .seed(`merchants/${merchantUid}`, { blocked: false })
  .seed(`restaurants/${merchantUid}`, { name: "Kebab House", address: "Agrabad, Chattogram", active: true, open: true, pickupLocation: { latitude: 22.335, longitude: 91.832 }, serviceAreaId: "ctg_core" })
  .seed(`restaurants/${merchantUid}/menu/${menuId}`, { name: "Kebab", price: 100, available: true });
const idem = key => ({ key, requestHash: "a".repeat(64) });
const create = (fake, body = baseBody, key = "food-create-key-0001") => createCustomerFoodOrder(env, customer, body, idem(key), opts(fake));

test("customer food create: derives customer and menu pricing from trusted Firestore data", async () => {
  const fake = world();
  const result = await create(fake);
  assert.equal(result.status, 201);
  const id = result.body.foodOrder.id;
  const order = fake.plain(`foodOrders/${id}`);
  assert.equal(order.customerUid, customer.uid);
  assert.equal(order.customerName, "Rahim");
  assert.equal(order.customerPhone, "01711111111");
  assert.equal(order.foodTotal, 200, "server computes menu total");
  assert.equal(order.items[0].name, "Kebab");
  assert.equal(order.merchantUid, merchantUid);
  assert.equal(order.status, "placed");
  assert.deepEqual(order.pickupLocation, { latitude: 22.335, longitude: 91.832 });
  assert.equal(order.serviceAreaId, "ctg_core");
  assert.equal(fake.list_("orderEvents").length, 1);
  assert.equal(fake.list_("adminAuditLogs").length, 1);
});

test("customer food create: idempotency prevents duplicate orders", async () => {
  const fake = world();
  const [a, b] = await Promise.all([create(fake), create(fake)]);
  assert.equal(fake.list_("foodOrders").length, 1);
  assert.equal(a.body.foodOrder.id, b.body.foodOrder.id);
});

test("customer food create: validates ownership, open merchant, menu availability and client fields", async () => {
  const fake = world();
  await assert.rejects(createCustomerFoodOrder(env, null, baseBody, idem("food-create-key-0002"), opts(fake)), e => e.status === 401);
  await assert.rejects(create(fake, { ...baseBody, customerUid: "attacker" }), e => e.code === "FIELD_NOT_ALLOWED");
  await assert.rejects(create(fake, { ...baseBody, items: [{ menuItemId: menuId, qty: 0 }] }), e => e.code === "INVALID_QUANTITY");
  await assert.rejects(create(fake, { ...baseBody, deliveryFee: 99999 }), e => e.code === "INVALID_DELIVERY_FEE");
  await assert.rejects(create(fake, { ...baseBody, deliveryFee: 100 }), e => e.code === "DELIVERY_FEE_MISMATCH");
  assert.equal(calculateLegacyFoodDeliveryFee(3.2), 140);
  assert.equal(calculateLegacyFoodDeliveryFee(5), 140);
  const closed = world().seed(`restaurants/${merchantUid}`, { name: "Kebab House", address: "Agrabad", active: true, open: false });
  await assert.rejects(create(closed), e => e.code === "RESTAURANT_CLOSED");
  const unavailable = world().seed(`restaurants/${merchantUid}/menu/${menuId}`, { name: "Kebab", price: 100, available: false });
  await assert.rejects(create(unavailable), e => e.code === "MENU_ITEM_UNAVAILABLE");
});

test("customer food cancel: only owner can cancel a placed, not-yet-accepted order", async () => {
  const fake = world();
  const created = await create(fake);
  const id = created.body.foodOrder.id;
  const result = await cancelCustomerFoodOrder(env, customer, id, opts(fake));
  assert.equal(result.status, "cancelled");
  assert.equal(fake.plain(`foodOrders/${id}`).status, "cancelled");
  assert.equal(fake.list_("orderEvents").length, 2);
  await assert.rejects(cancelCustomerFoodOrder(env, { uid: "someone-else-0001" }, id, opts(fake)), e => e.status === 404);
  await assert.rejects(cancelCustomerFoodOrder(env, customer, "bad", opts(fake)), e => e.status === 400);
});

test("customer food cancel: cannot cancel once accepted or linked to a delivery", async () => {
  const fake = world();
  const created = await create(fake);
  const id = created.body.foodOrder.id;
  fake.seed(`foodOrders/${id}`, { ...fake.plain(`foodOrders/${id}`), status: "accepted", tn: "CHV-ABC234" });
  await assert.rejects(cancelCustomerFoodOrder(env, customer, id, opts(fake)), e => e.code === "FOOD_ORDER_NOT_CANCELLABLE");
  assert.equal(parseCustomerFoodOrder(baseBody).items.length, 1);
});

test("food-order list API scopes customers and merchants to their own records", async () => {
  const fake = world()
    .seed("foodOrders/foodOrder00000000001", { customerUid: customer.uid, merchantUid, status: "placed", createdAt: new Date("2026-11-25T10:00:00Z") })
    .seed("foodOrders/foodOrder00000000002", { customerUid: "other-customer-0001", merchantUid: "other-merchant-0001", status: "placed" });
  const customerRows = await listOwnedLegacyFoodOrders(env, customer, { client: fake });
  assert.equal(customerRows.foodOrders.length, 1);
  assert.equal(customerRows.foodOrders[0].id, "foodOrder00000000001");
  const merchantRows = await listOwnedLegacyFoodOrders(env, { uid: merchantUid, role: "merchant" }, { client: fake });
  assert.equal(merchantRows.foodOrders.length, 1);
  assert.equal(merchantRows.foodOrders[0].merchantUid, merchantUid);
});
