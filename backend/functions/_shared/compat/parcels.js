import { runIdempotent } from "../firestore/idempotency.js";
import { createAuditEvent } from "../audit.js";
import { httpError, requireObject, requireString } from "../phase7/validation.js";
import { isLegacyTn, normalizeMerchant, toLegacyPhone } from "./legacy-schema.js";
import { queueInitialDispatch } from "../logistics/initial-dispatch.js";

const makeId = () => crypto.randomUUID().replaceAll("-", "");
const TN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 symbols: 256 % 32 === 0, so no modulo bias
export function generateTrackingNumber() {
  let out = "";
  for (const byte of crypto.getRandomValues(new Uint8Array(6))) out += TN_ALPHABET[byte % TN_ALPHABET.length];
  return `CHV-${out}`;
}

// Field allowlists and limits copied from validOrder() in the legacy firestore.rules, so the API accepts exactly what the
// legacy clients already send — and nothing else.
const STRING_LIMITS = { vendor: 120, phone: 30, pickup: 300, drop: 300, customerName: 120, customerPhone: 30, ptype: 30, date: 40, later: 40, name: 120, addr: 300, product: 300, from: 300 };
const FIELDS = {
  book: ["vendor", "phone", "pickup", "drop", "customerName", "customerPhone", "ptype", "cod", "date", "later", "hasVoice", "photoCount", "pickupLocation"],
  order: ["name", "phone", "addr", "product", "from", "hasVoice", "photoCount", "pickupLocation"]
};

export function parseLegacyParcel(body) {
  requireObject(body);
  const type = body.type;
  if (!["book", "order"].includes(type)) throw httpError(400, "INVALID_PARCEL_TYPE", "type must be book or order. Food orders are created only by the food-order bridge.");
  const allowed = new Set(["type", "tn", ...FIELDS[type]]);
  for (const key of Object.keys(body)) if (!allowed.has(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `Field ${key} is not allowed for a ${type} order.`);
  let tn = null;
  if (body.tn != null) {
    if (!isLegacyTn(body.tn)) throw httpError(400, "INVALID_TRACKING_NUMBER", "tn must look like CHV-XXXXXX.");
    tn = body.tn;
  }
  const fields = {};
  for (const key of FIELDS[type]) {
    const value = body[key];
    if (value == null) continue;
    if (key in STRING_LIMITS) fields[key] = requireString(value, key, { min: 0, max: STRING_LIMITS[key] });
    else if (key === "cod") {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 10000000) throw httpError(400, "INVALID_COD", "cod must be a number between 0 and 10,000,000.");
      fields.cod = value;
    } else if (key === "pickupLocation") {
      const point = value;
      if (!point || typeof point !== "object" || Array.isArray(point)
        || Object.keys(point).some(k => !["latitude", "longitude"].includes(k))
        || !Number.isFinite(point.latitude) || point.latitude < -90 || point.latitude > 90
        || !Number.isFinite(point.longitude) || point.longitude < -180 || point.longitude > 180) {
        throw httpError(400, "INVALID_PICKUP_LOCATION", "pickupLocation must contain valid latitude and longitude.");
      }
      fields.pickupLocation = { latitude: point.latitude, longitude: point.longitude };
    } else if (key === "hasVoice") {
      if (typeof value !== "boolean") throw httpError(400, "INVALID_INPUT", "hasVoice must be a boolean.");
      fields.hasVoice = value;
    } else if (key === "photoCount") {
      if (!Number.isInteger(value) || value < 0 || value > 8) throw httpError(400, "INVALID_INPUT", "photoCount must be an integer from 0 to 8.");
      fields.photoCount = value;
    }
  }
  return { type, tn, fields };
}

/** Who is creating this order? Decided from server-side documents, never from the request body. */
async function resolveCreator(tx, user) {
  const merchantDoc = await tx.get(`merchants/${user.uid}`);
  const merchant = normalizeMerchant(merchantDoc, user.uid);
  if (merchant && merchant.source === "legacy") {
    if (!merchant.active) throw httpError(403, "MERCHANT_BLOCKED", "This merchant account is blocked.");
    return { kind: "merchant", merchantUid: user.uid };
  }
  const customer = await tx.get(`customers/${user.uid}`);
  if (customer) {
    const phone = toLegacyPhone(customer.phone);
    if (!phone || typeof customer.name !== "string" || !customer.name) throw httpError(409, "CUSTOMER_PROFILE_INCOMPLETE", "The customer profile is incomplete.");
    return { kind: "customer", merchantUid: null, name: customer.name.slice(0, 120), phone };
  }
  throw httpError(403, "PARCEL_CREATOR_NOT_ALLOWED", "Only an approved merchant or a registered customer can create a delivery order.");
}

export async function createLegacyParcel(env, user, body, idempotency, options = {}) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  const input = parseLegacyParcel(body);
  if (!idempotency?.key || !idempotency?.requestHash) throw httpError(400, "IDEMPOTENCY_REQUIRED", "Idempotency-Key is required.");
  const run = options.runIdempotent || runIdempotent;
  return run(env, { scope: `legacy.parcel.create:${user.uid}`, key: idempotency.key, requestHash: idempotency.requestHash, actorUid: user.uid }, async tx => {
    const creator = await resolveCreator(tx, user);
    const tn = input.tn || generateTrackingNumber();
    if (await tx.get(`orders/${tn}`)) throw httpError(409, "TRACKING_NUMBER_TAKEN", "That tracking number is already in use. Retry without tn or with a new one.");
    const fields = { ...input.fields };
    if (creator.kind === "customer") {
      // Customer identity fields are derived from the verified customer profile so ownership hints cannot be spoofed.
      fields.phone = creator.phone;
      if (input.type === "book") fields.vendor = creator.name; else fields.name = creator.name;
      if (input.type === "book" && fields.cod == null) fields.cod = 0;
    }
    const timestamp = new Date();
    const initialDispatch = await queueInitialDispatch(tx, { source: "legacy_order", orderKey: `legacy_${tn}`, orderId: tn, trackingNumber: tn, customerUid: user.uid }, timestamp);
    tx.create(`orders/${tn}`, { tn, type: input.type, status: "Order Received", merchantUid: creator.merchantUid, createdAt: timestamp, ...fields, ownerUid: user.uid, compatVersion: 11 });
    tx.create(`tracking/${tn}`, { status: "Order Received", updatedAt: timestamp });
    const eventId = makeId();
    tx.create(`orderEvents/${eventId}`, { schemaVersion: 1, eventId, orderId: tn, actorUid: user.uid, actorRole: creator.kind, type: "legacy_order.created", fromStatus: null, toStatus: "Order Received", metadata: { type: input.type, origin: creator.kind }, createdAt: timestamp });
    createAuditEvent(tx, { actorUid: user.uid, actorRole: creator.kind, action: "legacy.parcel.create", targetType: "legacy_order", targetId: tn, metadata: { type: input.type, origin: creator.kind } });
    return { status: 201, body: { ok: true, order: { trackingNumber: tn, type: input.type, status: "Order Received", origin: creator.kind }, dispatch: initialDispatch } };
  }, options);
}
