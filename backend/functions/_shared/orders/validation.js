import { httpError, requireDocumentId, requireObject, requireString } from "../phase7/validation.js";

const PAYMENT_METHODS = new Set(["cod", "online"]);

export function parseCreateOrder(body) {
  requireObject(body);
  const allowed = new Set(["items", "deliveryAddress", "paymentMethod", "customerNote"]);
  for (const key of Object.keys(body)) if (!allowed.has(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be submitted for an order.`);
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) throw httpError(400, "INVALID_ORDER_ITEMS", "items must contain between 1 and 50 entries.");
  const merged = new Map();
  for (const row of body.items) {
    requireObject(row, "item");
    for (const key of Object.keys(row)) if (!["productId", "variantId", "quantity"].includes(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `Item field ${key} is not allowed.`);
    const productId = requireDocumentId(row.productId, "productId");
    const variantId = row.variantId == null ? null : requireDocumentId(row.variantId, "variantId");
    if (!Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > 999) throw httpError(400, "INVALID_QUANTITY", "Each item quantity must be an integer from 1 to 999.");
    const key = `${productId}:${variantId || "base"}`;
    const prior = merged.get(key);
    if (prior && prior.quantity + row.quantity > 999) throw httpError(400, "INVALID_QUANTITY", "Combined item quantity is too large.");
    merged.set(key, { productId, variantId, quantity: (prior?.quantity || 0) + row.quantity });
  }
  const address = requireObject(body.deliveryAddress, "deliveryAddress");
  const addressAllowed = new Set(["recipientName", "phone", "addressLine", "cityId", "zoneId", "latitude", "longitude", "instructions"]);
  for (const key of Object.keys(address)) if (!addressAllowed.has(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `Delivery address field ${key} is not allowed.`);
  const deliveryAddress = {
    recipientName: requireString(address.recipientName, "recipientName", { max: 100 }),
    phone: requireString(address.phone, "phone", { min: 7, max: 24, pattern: /^\+?[0-9 ()-]+$/ }),
    addressLine: requireString(address.addressLine, "addressLine", { max: 500 }),
    cityId: requireDocumentId(address.cityId, "cityId"),
    zoneId: address.zoneId == null ? null : requireDocumentId(address.zoneId, "zoneId"),
    instructions: address.instructions == null ? null : requireString(address.instructions, "instructions", { max: 500 })
  };
  if (address.latitude != null || address.longitude != null) {
    if (typeof address.latitude !== "number" || !Number.isFinite(address.latitude) || address.latitude < -90 || address.latitude > 90 || typeof address.longitude !== "number" || !Number.isFinite(address.longitude) || address.longitude < -180 || address.longitude > 180) throw httpError(400, "INVALID_COORDINATES", "Both latitude and longitude must be valid coordinates.");
    deliveryAddress.latitude = address.latitude;
    deliveryAddress.longitude = address.longitude;
  }
  const paymentMethod = requireString(body.paymentMethod, "paymentMethod", { max: 16 });
  if (!PAYMENT_METHODS.has(paymentMethod)) throw httpError(400, "INVALID_PAYMENT_METHOD", "paymentMethod must be cod or online.");
  const customerNote = body.customerNote == null ? null : requireString(body.customerNote, "customerNote", { max: 500 });
  return { items: [...merged.values()], deliveryAddress, paymentMethod, customerNote };
}

export function parseMerchantDecision(body) {
  requireObject(body);
  const allowed = new Set(["decision", "reason"]);
  for (const key of Object.keys(body)) if (!allowed.has(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be changed.`);
  const decision = requireString(body.decision, "decision", { max: 16 });
  if (!["accept", "reject"].includes(decision)) throw httpError(400, "INVALID_DECISION", "decision must be accept or reject.");
  const reason = body.reason == null ? null : requireString(body.reason, "reason", { max: 300 });
  if (decision === "reject" && !reason) throw httpError(400, "REJECTION_REASON_REQUIRED", "A reason is required when rejecting an order.");
  return { decision, reason };
}
