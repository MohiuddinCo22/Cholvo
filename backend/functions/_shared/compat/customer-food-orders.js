import { runTransaction } from "../firestore/transaction.js";
import { runIdempotent } from "../firestore/idempotency.js";
import { FirestoreRestClient } from "../firestore/client.js";
import { createAuditEvent } from "../audit.js";
import { httpError, requireObject, requireString } from "../phase7/validation.js";
import { normalizeMerchant, toLegacyPhone } from "./legacy-schema.js";

const makeId = () => crypto.randomUUID().replaceAll("-", "");
const FOOD_ID_RE = /^[A-Za-z0-9]{20,40}$/;
const validPickupLocation = value => !!value && typeof value === "object" && !Array.isArray(value) && Number.isFinite(value.latitude) && value.latitude >= -90 && value.latitude <= 90 && Number.isFinite(value.longitude) && value.longitude >= -180 && value.longitude <= 180;
export function calculateLegacyFoodDeliveryFee(distanceKm) {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return 0;
  if (distanceKm <= 1) return 80;
  if (distanceKm <= 2) return 100;
  if (distanceKm <= 3) return 120;
  if (distanceKm <= 5) return 140;
  return 140 + Math.ceil(distanceKm - 5) * 10;
}

export function parseCustomerFoodOrder(body) {
  requireObject(body);
  const allowed = new Set(["restaurantId", "address", "items", "deliveryFee", "distanceKm", "note"]);
  for (const key of Object.keys(body)) if (!allowed.has(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be supplied.`);
  const restaurantId = requireString(body.restaurantId, "restaurantId", { min: 8, max: 128 });
  const address = requireString(body.address, "address", { min: 4, max: 300 });
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 30) throw httpError(400, "INVALID_ITEMS", "items must contain between 1 and 30 menu items.");
  const items = body.items.map((item, index) => {
    requireObject(item);
    for (const key of Object.keys(item)) if (!["menuItemId", "qty"].includes(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `items[${index}].${key} cannot be supplied.`);
    const menuItemId = requireString(item.menuItemId, `items[${index}].menuItemId`, { min: 1, max: 128 });
    if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > 50) throw httpError(400, "INVALID_QUANTITY", `items[${index}].qty must be from 1 to 50.`);
    return { menuItemId, qty: item.qty };
  });
  if (typeof body.deliveryFee !== "number" || !Number.isFinite(body.deliveryFee) || body.deliveryFee < 0 || body.deliveryFee > 2000) throw httpError(400, "INVALID_DELIVERY_FEE", "deliveryFee must be between 0 and 2,000.");
  let distanceKm = null;
  if (body.distanceKm != null) {
    if (typeof body.distanceKm !== "number" || !Number.isFinite(body.distanceKm) || body.distanceKm < 0 || body.distanceKm > 300) throw httpError(400, "INVALID_DISTANCE", "distanceKm is invalid.");
    distanceKm = body.distanceKm;
  }
  const note = body.note == null ? "" : requireString(body.note, "note", { min: 0, max: 200 });
  const expectedFee = distanceKm == null ? 100 : calculateLegacyFoodDeliveryFee(distanceKm);
  if (body.deliveryFee !== expectedFee) throw httpError(400, "DELIVERY_FEE_MISMATCH", "deliveryFee does not match the server pricing table.");
  return { restaurantId, address, items, deliveryFee: expectedFee, distanceKm, note };
}

export async function createCustomerFoodOrder(env, user, body, idempotency, options = {}) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  const input = parseCustomerFoodOrder(body);
  if (!idempotency?.key || !idempotency?.requestHash) throw httpError(400, "IDEMPOTENCY_REQUIRED", "Idempotency-Key is required.");
  const run = options.runIdempotent || runIdempotent;
  return run(env, { scope: `legacy.food.create:${user.uid}`, key: idempotency.key, requestHash: idempotency.requestHash, actorUid: user.uid }, async tx => {
    const [customer, merchantDoc, restaurant] = await Promise.all([
      tx.get(`customers/${user.uid}`), tx.get(`merchants/${input.restaurantId}`), tx.get(`restaurants/${input.restaurantId}`)
    ]);
    const merchant = normalizeMerchant(merchantDoc, input.restaurantId);
    if (!customer) throw httpError(409, "CUSTOMER_PROFILE_NOT_FOUND", "Complete your customer profile before ordering.");
    const customerPhone = toLegacyPhone(customer.phone);
    if (!customerPhone || typeof customer.name !== "string" || !customer.name.trim()) throw httpError(409, "CUSTOMER_PROFILE_INCOMPLETE", "Customer profile name and phone are required.");
    if (!merchant || !merchant.active) throw httpError(403, "MERCHANT_BLOCKED", "This merchant is not active.");
    if (!restaurant || restaurant.active !== true || restaurant.open === false) throw httpError(409, "RESTAURANT_CLOSED", "This restaurant is currently unavailable.");

    const verifiedItems = [];
    for (const requested of input.items) {
      const menu = await tx.get(`restaurants/${input.restaurantId}/menu/${requested.menuItemId}`);
      if (!menu || menu.available !== true) throw httpError(409, "MENU_ITEM_UNAVAILABLE", "One or more selected menu items are unavailable.");
      if (typeof menu.name !== "string" || !Number.isFinite(Number(menu.price)) || Number(menu.price) < 0) throw httpError(409, "MENU_ITEM_INVALID", "A selected menu item has invalid catalog data.");
      verifiedItems.push({ menuItemId: requested.menuItemId, name: menu.name.slice(0, 120), price: Number(menu.price), qty: requested.qty });
    }
    const foodTotal = verifiedItems.reduce((sum, item) => sum + item.price * item.qty, 0);
    if (!Number.isSafeInteger(Math.round(foodTotal * 100)) || foodTotal > 1000000) throw httpError(400, "ORDER_TOTAL_TOO_LARGE", "The order total is too large.");
    const restaurantName = String(restaurant.name || "").slice(0, 120);
    const pickup = String(restaurant.address || "").slice(0, 300);
    if (!restaurantName || !pickup) throw httpError(409, "RESTAURANT_PROFILE_INCOMPLETE", "Restaurant name and pickup address are required.");
    const foodOrderId = makeId();
    const now = new Date();
    const data = {
      customerUid: user.uid, customerName: customer.name.trim().slice(0, 120), customerPhone,
      address: input.address,
      restaurantId: input.restaurantId, restaurantName, pickup, merchantUid: input.restaurantId,
      ...(validPickupLocation(restaurant.pickupLocation) ? { pickupLocation: { latitude: restaurant.pickupLocation.latitude, longitude: restaurant.pickupLocation.longitude } } : {}),
      ...(typeof restaurant.serviceAreaId === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(restaurant.serviceAreaId) ? { serviceAreaId: restaurant.serviceAreaId } : {}),
      items: verifiedItems.map(({ name, price, qty }) => ({ name, price, qty })), foodTotal,
      deliveryFee: input.deliveryFee, ...(input.distanceKm != null ? { distanceKm: input.distanceKm } : {}),
      ...(input.note ? { note: input.note } : {}), status: "placed", createdAt: now, updatedAt: now, compatVersion: 11
    };
    tx.create(`foodOrders/${foodOrderId}`, data);
    const eventId = makeId();
    tx.create(`orderEvents/${eventId}`, { schemaVersion: 1, eventId, orderId: foodOrderId, actorUid: user.uid, actorRole: "customer", type: "legacy_food.created", fromStatus: null, toStatus: "placed", metadata: { merchantUid: input.restaurantId, foodTotal, deliveryFee: input.deliveryFee }, createdAt: now });
    createAuditEvent(tx, { actorUid: user.uid, actorRole: "customer", action: "legacy.food.create", targetType: "legacy_food_order", targetId: foodOrderId, metadata: { merchantUid: input.restaurantId, foodTotal, deliveryFee: input.deliveryFee } });
    return { status: 201, body: { ok: true, foodOrder: { id: foodOrderId, status: "placed", foodTotal, deliveryFee: input.deliveryFee, restaurantName } } };
  }, options);
}

export async function cancelCustomerFoodOrder(env, user, foodOrderId, options = {}) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  if (typeof foodOrderId !== "string" || !FOOD_ID_RE.test(foodOrderId)) throw httpError(400, "INVALID_INPUT", "foodOrderId is invalid.");
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = `foodOrders/${foodOrderId}`;
    const order = await tx.get(path);
    if (!order || order.customerUid !== user.uid) throw httpError(404, "FOOD_ORDER_NOT_FOUND", "Food order was not found.");
    if (order.status === "cancelled") return { ok: true, replayed: true, id: foodOrderId, status: "cancelled" };
    if (order.status !== "placed" || order.tn) throw httpError(409, "FOOD_ORDER_NOT_CANCELLABLE", "This order can no longer be cancelled in the app.");
    const now = new Date();
    tx.update(path, { status: "cancelled", updatedAt: now, cancelledAt: now, cancelledBy: user.uid });
    const eventId = makeId();
    tx.create(`orderEvents/${eventId}`, { schemaVersion: 1, eventId, orderId: foodOrderId, actorUid: user.uid, actorRole: "customer", type: "legacy_food.cancelled", fromStatus: "placed", toStatus: "cancelled", metadata: {}, createdAt: now });
    createAuditEvent(tx, { actorUid: user.uid, actorRole: "customer", action: "legacy.food.cancel", targetType: "legacy_food_order", targetId: foodOrderId, metadata: {} });
    return { ok: true, id: foodOrderId, status: "cancelled" };
  }, options);
}

export async function listOwnedLegacyFoodOrders(env, user, options = {}) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  const client = options.client || new FirestoreRestClient(env, options);
  const merchantDoc = await client.get(`merchants/${user.uid}`);
  const merchant = normalizeMerchant(merchantDoc, user.uid);
  const field = merchantDoc ? "merchantUid" : "customerUid";
  if (field === "merchantUid" && (!merchant || !merchant.active)) throw httpError(403, "MERCHANT_BLOCKED", "This merchant account is not active.");
  const rows = await client.list("foodOrders", { filters: [{ field, op: "EQUAL", value: user.uid }], pageSize: 100 });
  return { ok: true, foodOrders: rows.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)) };
}
