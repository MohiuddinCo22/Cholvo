import { runTransaction } from "../firestore/transaction.js";
import { createAuditEvent } from "../audit.js";
import { httpError, requireObject, requireString } from "../phase7/validation.js";
import { generateTrackingNumber } from "./parcels.js";
import { normalizeFoodOrder, normalizeMerchant, toLegacyPhone } from "./legacy-schema.js";
import { queueInitialDispatch } from "../logistics/initial-dispatch.js";

const makeId = () => crypto.randomUUID().replaceAll("-", "");
const isAdmin = user => ["admin", "super_admin"].includes(user?.role);
const FOOD_ORDER_ID = /^[A-Za-z0-9]{8,40}$/; // Firestore auto-ids are 20 chars

export function parseFoodDecision(body) {
  requireObject(body);
  for (const key of Object.keys(body)) if (!["decision", "reason"].includes(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be supplied.`);
  const decision = requireString(body.decision, "decision", { max: 16 });
  if (!["accept", "reject", "ready"].includes(decision)) throw httpError(400, "INVALID_DECISION", "decision must be accept, reject or ready.");
  const reason = body.reason == null ? null : requireString(body.reason, "reason", { min: 3, max: 300 });
  if (decision === "reject" && !reason) throw httpError(400, "REJECTION_REASON_REQUIRED", "A reason is required when rejecting an order.");
  return { decision, reason };
}

/**
 * POST /api/legacy/food-orders/{foodOrderId}/decision
 * Replaces the Merchant App's client-side batch (orders/{tn} + tracking/{tn} + foodOrders update). The server:
 *   - verifies the caller owns the food order (merchantUid) and the legacy merchant is not blocked (or is an admin),
 *   - enforces placed -> accepted|rejected and accepted -> ready,
 *   - on accept creates orders/{tn} + tracking/{tn} + links foodOrders.tn in ONE transaction,
 *   - is naturally idempotent: re-accepting an already accepted order returns the same tn and writes nothing.
 */
export async function decideLegacyFoodOrder(env, user, foodOrderId, body, options = {}) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  if (typeof foodOrderId !== "string" || !FOOD_ORDER_ID.test(foodOrderId)) throw httpError(400, "INVALID_INPUT", "foodOrderId is invalid.");
  const input = parseFoodDecision(body);
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = `foodOrders/${foodOrderId}`;
    const raw = await tx.get(path);
    if (!raw) throw httpError(404, "FOOD_ORDER_NOT_FOUND", "Food order was not found.");
    const food = normalizeFoodOrder(raw, foodOrderId);
    const admin = isAdmin(user);
    if (!admin) {
      if (food.merchantUid !== user.uid) throw httpError(403, "ORDER_SCOPE_DENIED", "This food order does not belong to your store.");
      const merchant = normalizeMerchant(await tx.get(`merchants/${user.uid}`), user.uid);
      if (!merchant || !merchant.active) throw httpError(403, "MERCHANT_BLOCKED", "This merchant account is not active.");
    }
    const timestamp = new Date();
    const actorRole = admin ? user.role : "merchant";

    // ---- natural idempotency / state machine
    if (input.decision === "accept") {
      if (food.status === "accepted" && food.tn) return { ok: true, replayed: true, foodOrderId, status: "accepted", trackingNumber: food.tn };
      if (food.status !== "placed") throw httpError(409, "FOOD_ORDER_NOT_PLACED", `A ${food.status} food order cannot be accepted.`);
    } else if (input.decision === "reject") {
      if (food.status === "rejected") return { ok: true, replayed: true, foodOrderId, status: "rejected" };
      if (food.status !== "placed") throw httpError(409, "FOOD_ORDER_NOT_PLACED", `A ${food.status} food order cannot be rejected.`);
    } else {
      if (food.status === "ready") return { ok: true, replayed: true, foodOrderId, status: "ready", trackingNumber: food.tn };
      if (food.status !== "accepted") throw httpError(409, "FOOD_ORDER_NOT_ACCEPTED", "Only an accepted food order can be marked ready.");
    }

    let tn = food.tn;
    if (input.decision === "accept") {
      tn = generateTrackingNumber();
      if (await tx.get(`orders/${tn}`)) throw httpError(409, "TRACKING_NUMBER_TAKEN", "A tracking number collision occurred; retry.");
    }

    // Queue the legacy-food first attempt atomically with acceptance. The source
    // order is created below with status "Order Received", which the scheduler validates.
    const initialDispatch = input.decision === "accept"
      ? await queueInitialDispatch(tx, { source: "legacy_order", orderKey: `legacy_${tn}`, orderId: tn, trackingNumber: tn, customerUid: food.customerUid }, timestamp)
      : null;

    // ---- writes (all reads are complete)
    const nextStatus = input.decision === "accept" ? "accepted" : input.decision === "reject" ? "rejected" : "ready";
    const patch = { status: nextStatus, updatedAt: timestamp, decidedBy: user.uid, decidedAt: timestamp };
    if (input.decision === "accept") patch.tn = tn;
    if (input.reason) patch.decisionReason = input.reason;
    tx.update(path, patch);
    if (input.decision === "accept") {
      const items = food.items.map(i => `${String(i?.name ?? "")} x${Number(i?.qty) || 0}`).join(", ").slice(0, 580);
      tx.create(`orders/${tn}`, {
        type: "food", tn, status: "Order Received", merchantUid: food.merchantUid,
        customerName: String(raw.customerName || "").slice(0, 120), customerPhone: String(toLegacyPhone(raw.customerPhone) || raw.customerPhone || "").slice(0, 30),
        pickup: String(raw.pickup || "").slice(0, 300), address: String(raw.address || "").slice(0, 300),
        ...(raw.pickupLocation && Number.isFinite(raw.pickupLocation.latitude) && raw.pickupLocation.latitude >= -90 && raw.pickupLocation.latitude <= 90 && Number.isFinite(raw.pickupLocation.longitude) && raw.pickupLocation.longitude >= -180 && raw.pickupLocation.longitude <= 180 ? { pickupLocation: { latitude: raw.pickupLocation.latitude, longitude: raw.pickupLocation.longitude } } : {}),
        ...(typeof raw.serviceAreaId === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(raw.serviceAreaId) ? { serviceAreaId: raw.serviceAreaId } : {}), items,
        cod: food.foodTotal + food.deliveryFee,
        restaurant: String(raw.restaurantName || "").slice(0, 120), restaurantName: String(raw.restaurantName || "").slice(0, 120),
        createdAt: timestamp, ownerUid: food.customerUid, foodOrderId, compatVersion: 11
      });
      tx.create(`tracking/${tn}`, { status: "Order Received", updatedAt: timestamp });
    }
    const eventId = makeId();
    tx.create(`orderEvents/${eventId}`, { schemaVersion: 1, eventId, orderId: tn || foodOrderId, actorUid: user.uid, actorRole, type: `legacy_food.${input.decision}`, fromStatus: food.status, toStatus: nextStatus, metadata: { foodOrderId, reason: input.reason }, createdAt: timestamp });
    createAuditEvent(tx, { actorUid: user.uid, actorRole, action: `legacy.food.${input.decision}`, targetType: "legacy_food_order", targetId: foodOrderId, metadata: { trackingNumber: tn, reason: input.reason } });
    return { status: input.decision === "accept" ? 201 : 200, body: { ok: true, foodOrderId, status: nextStatus, trackingNumber: tn, ...(initialDispatch ? { dispatch: initialDispatch } : {}) } };
  }, options);
}
