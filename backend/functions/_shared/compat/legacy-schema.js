// Phase 11 — pure (no I/O) adapters between the LEGACY CHOLVO data shapes (website, Customer/Merchant/Rider apps)
// and the CANONICAL Phase 9/10 shapes. Nothing in this file reads or writes Firestore.
//
// Rule of thumb used everywhere in Phase 11:
//   * Legacy collections are never renamed or deleted.
//   * A document is classified by SHAPE (id pattern / schemaVersion), never by collection name alone,
//     because `orders`, `riders` and `merchants` are shared names with incompatible schemas.

export const LEGACY_TN_RE = /^CHV-[A-HJ-NP-Z2-9]{6}$/; // identical to validTn() in the legacy firestore.rules
export const LOCAL_PHONE_RE = /^01[0-9]{9}$/;

export const isLegacyTn = value => typeof value === "string" && LEGACY_TN_RE.test(value);
export const hasSchemaVersion = doc => Number.isInteger(doc?.schemaVersion) && doc.schemaVersion >= 1;

// ---------------------------------------------------------------- phone / identity helpers
/** Convert +8801XXXXXXXXX / 8801XXXXXXXXX / 01XXXXXXXXX (with spaces, dashes, brackets) to the legacy 01XXXXXXXXX form, else null. */
export function toLegacyPhone(value) {
  if (typeof value !== "string") return null;
  let digits = value.replace(/[\s()-]/g, "");
  if (digits.startsWith("+880")) digits = `0${digits.slice(4)}`;
  else if (digits.startsWith("880") && digits.length === 13) digits = `0${digits.slice(3)}`;
  return LOCAL_PHONE_RE.test(digits) ? digits : null;
}

/** Legacy customers sign in as <phone>@cholvo.app, riders as <phone>@rider.cholvo.app. Returns the local phone or null. */
export function phoneFromAuthEmail(email, kind = "customer") {
  if (typeof email !== "string") return null;
  const suffix = kind === "rider" ? "@rider.cholvo.app" : "@cholvo.app";
  const lower = email.toLowerCase();
  if (!lower.endsWith(suffix)) return null;
  const phone = lower.slice(0, -suffix.length);
  return LOCAL_PHONE_RE.test(phone) ? phone : null;
}

// ---------------------------------------------------------------- status vocabularies
export const LEGACY_PUBLIC_STATUSES = Object.freeze(["Order Received", "Picked Up", "On the Way", "Dropped Off", "Delivered", "Cancelled", "Returned"]);
export const LEGACY_TERMINAL_STATUSES = Object.freeze(["Delivered", "Cancelled", "Returned"]);
export const LEGACY_RIDER_STAGES = Object.freeze(["ASSIGNED", "ACCEPTED", "GOING_TO_PICKUP", "ARRIVED_PICKUP", "PICKED_UP", "GOING_TO_CUSTOMER", "DELIVERED", "REJECTED"]);

/** canonical delivery `stage` (fine grained) -> legacy orders.riderStage */
export const STAGE_TO_LEGACY = Object.freeze({
  offered: "ASSIGNED", accepted: "ACCEPTED", going_to_pickup: "GOING_TO_PICKUP", arrived_pickup: "ARRIVED_PICKUP",
  picked_up: "PICKED_UP", going_to_customer: "GOING_TO_CUSTOMER", delivered: "DELIVERED", rejected: "REJECTED", expired: "REJECTED"
});
/** legacy riderStage -> the public (tracking) status it implies. Stages not listed leave the public status unchanged. */
export const PUBLIC_STATUS_OF_LEGACY_STAGE = Object.freeze({ PICKED_UP: "Picked Up", GOING_TO_CUSTOMER: "On the Way", DELIVERED: "Delivered" });
/** Intermediate stages a rider may report (server-validated order). `accepted` -> ... -> picked_up -> going_to_customer */
export const PRE_PICKUP_STAGES = Object.freeze(["accepted", "going_to_pickup", "arrived_pickup"]);

export function canonicalOrderStatus(publicStatus) {
  return ({ "Order Received": "confirmed", "Picked Up": "picked_up", "On the Way": "in_transit", "Dropped Off": "arrived_dropoff", Delivered: "delivered", Cancelled: "cancelled", Returned: "returned" })[publicStatus] || "unknown";
}

// ---------------------------------------------------------------- legacy ORDER (orders/{CHV-XXXXXX})
const str = value => (typeof value === "string" ? value : "");

/** Normalised, read-only view of a legacy order. Returns null when the id/doc is not a legacy order. */
export function normalizeLegacyOrder(doc, id) {
  if (!doc || !isLegacyTn(id)) return null;
  const type = doc.type;
  const orderType = type === "food" ? "food" : type === "order" ? "anything" : "parcel";
  const customerOrigin = (type === "book" || type === "order") && (doc.merchantUid == null);
  return {
    kind: "legacy_order",
    orderKey: `legacy_${id}`,
    trackingNumber: id,
    legacyType: type || null,
    orderType,
    publicStatus: str(doc.status) || "Order Received",
    canonicalStatus: canonicalOrderStatus(doc.status),
    riderStage: doc.riderStage ?? (doc.riderId ? "ASSIGNED" : null),
    riderId: str(doc.riderId) || null,
    merchantUid: doc.merchantUid ?? null,
    ownerUid: str(doc.ownerUid) || null,
    // only customer-created book/order documents carry the customer's own phone in `phone`; this is the legacy ownership hint
    ownerPhone: customerOrigin ? toLegacyPhone(doc.phone) : (type === "food" ? toLegacyPhone(doc.customerPhone) : null),
    foodOrderId: str(doc.foodOrderId) || null,
    cod: Number.isFinite(Number(doc.cod)) ? Number(doc.cod) : 0,
    pickup: { name: str(doc.vendor) || str(doc.from) || str(doc.restaurantName) || null, address: str(doc.pickup) || str(doc.from) || null, phone: type === "order" ? null : toLegacyPhone(doc.phone) },
    dropoff: { name: str(doc.customerName) || str(doc.name) || null, address: str(doc.drop) || str(doc.addr) || str(doc.address) || null, phone: toLegacyPhone(doc.customerPhone || doc.phone) },
    createdAt: doc.createdAt ?? null
  };
}

// ---------------------------------------------------------------- RIDER identity
export const CANONICAL_RIDER_STATUSES = Object.freeze(["pending_verification", "verification_submitted", "active", "rejected", "suspended"]);
const LEGACY_APPROVAL_OF_STATUS = Object.freeze({ pending_verification: "PENDING", verification_submitted: "PENDING", active: "APPROVED", rejected: "REJECTED", suspended: "BLOCKED" });

/** canonical -> the legacy projection fields the Rider App / legacy rules / legacy admin panel read. Server-written ONLY. */
export function legacyRiderMirror({ status, online }) {
  return { approvalStatus: LEGACY_APPROVAL_OF_STATUS[status] || "PENDING", active: status !== "suspended", isOnline: status === "active" && online === true };
}

export const mapLegacyVehicle = value => ({ Cycle: "bicycle", Bike: "motorcycle", "E-bike": "other" })[value] || "other";

/** Classify the evidence behind a legacy approval so migration can flag riders created without any KYC. */
export function legacyApprovalEvidence(doc) {
  if (doc?.privacyAccepted === true && typeof doc.photo === "string" && doc.photo.length > 0) return "legacy_self_signup";
  if (typeof doc?.authUid === "string" && doc.authUid) return "legacy_admin_created";
  return "legacy_no_login";
}

/**
 * Single place that answers "what is this rider's effective lifecycle state?".
 * - Canonical documents (schemaVersion >= 1): `status` is authoritative. If a legacy mirror field says BLOCKED / REJECTED /
 *   active=false, the MOST RESTRICTIVE state wins (fail closed) and `drift` is reported for reconciliation.
 * - Legacy documents: approvalStatus/active are read-through (grandfathered), nothing is written.
 */
export function normalizeRider(doc, id) {
  if (!doc) return null;
  // Legacy rider documents never carry `status`; anything with a string `status` (or a schemaVersion) is canonical.
  if (typeof doc.status === "string" || (hasSchemaVersion(doc) && !doc.approvalStatus)) {
    let status = CANONICAL_RIDER_STATUSES.includes(doc.status) ? doc.status : "suspended";
    let drift = null;
    const blockedMirror = doc.approvalStatus === "BLOCKED" || doc.active === false;
    const rejectedMirror = doc.approvalStatus === "REJECTED";
    // An admin's deliberate Deactivate (active:false + deactivatedBy, written by the Phase 12 admin API) is a pause, not drift.
    const deliberatePause = doc.active === false && typeof doc.deactivatedBy === "string" && doc.approvalStatus !== "BLOCKED" && doc.approvalStatus !== "REJECTED";
    if (status === "active" && (blockedMirror || rejectedMirror)) { status = blockedMirror ? "suspended" : "rejected"; drift = deliberatePause ? null : "legacy_mirror_more_restrictive"; }
    else if (doc.approvalStatus && doc.approvalStatus !== legacyRiderMirror({ status, online: false }).approvalStatus) drift = "legacy_mirror_mismatch";
    const online = status === "active" && doc.online === true;
    return { riderUid: id, source: "canonical", hasLogin: true, status, online, verificationStatus: doc.verification?.status || "not_submitted", drift, raw: doc };
  }
  const approval = doc.approvalStatus || "PENDING";
  let status;
  if (approval === "APPROVED") status = doc.active === false ? "suspended" : "active";
  else if (approval === "BLOCKED") status = "suspended";
  else if (approval === "REJECTED") status = "rejected";
  else status = "pending_verification";
  const hasLogin = typeof doc.authUid === "string" && doc.authUid === id;
  return {
    riderUid: id, source: "legacy", hasLogin, status, online: status === "active" && doc.isOnline === true,
    verificationStatus: status === "active" ? (legacyApprovalEvidence(doc) === "legacy_self_signup" ? "legacy_approved" : "legacy_unverified") : "not_submitted",
    drift: null, raw: doc
  };
}

/** Additive, idempotent patch that upgrades a legacy rider document in place to the canonical shape. Never touches legacy fields. */
export function canonicalRiderUpgradePatch(doc, id, now = new Date()) {
  const view = normalizeRider(doc, id);
  const evidence = legacyApprovalEvidence(doc);
  return {
    schemaVersion: 1, riderUid: id,
    displayName: str(doc.name) || str(doc.firstName) || "Rider",
    phone: str(doc.phone), vehicleType: mapLegacyVehicle(doc.vehicleType), legacyVehicleType: doc.vehicleType ?? null,
    legacyCity: doc.city ?? null, legacyZone: doc.zone ?? null,
    status: view.status, online: view.online,
    verification: {
      status: view.status === "active" ? view.verificationStatus : (view.status === "rejected" ? "rejected" : "not_submitted"),
      documents: [], submittedAt: null, reviewedAt: view.status === "active" ? now : null, reviewedBy: null, source: evidence
    },
    migratedFromLegacyAt: now, updatedAt: now
  };
}

// ---------------------------------------------------------------- MERCHANT identity
/** Legacy merchants/{authUid} {blocked:boolean}  vs  Phase 7 merchants/{merchantId} {ownerUid,status}. */
export function normalizeMerchant(doc, id) {
  if (!doc) return null;
  if (hasSchemaVersion(doc) || typeof doc.ownerUid === "string") return { merchantId: doc.merchantId || id, ownerUid: doc.ownerUid || null, active: doc.status === "active", source: "canonical", legacyBusinessType: doc.businessType ?? null };
  return { merchantId: id, ownerUid: id, active: doc.blocked === false, source: "legacy", legacyBusinessType: doc.businessType ?? null };
}

// ---------------------------------------------------------------- legacy FOOD ORDER (foodOrders/{autoId})
export function normalizeFoodOrder(doc, id) {
  if (!doc) return null;
  return {
    foodOrderId: id, customerUid: doc.customerUid, merchantUid: doc.merchantUid, restaurantId: doc.restaurantId,
    status: doc.status, tn: str(doc.tn) || null,
    items: Array.isArray(doc.items) ? doc.items : [],
    foodTotal: Number(doc.foodTotal) || 0, deliveryFee: Number(doc.deliveryFee) || 0
  };
}

// ---------------------------------------------------------------- time formatting used by legacy tracking.times
/** The legacy rider app wrote device-local strings such as "23 Nov, 3:05 pm". The server writes the same style in Dhaka time. */
export function legacyTimeLabel(date = new Date()) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(date);
}
