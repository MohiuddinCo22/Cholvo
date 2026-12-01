import { runTransaction } from "../firestore/transaction.js";
import { runIdempotent } from "../firestore/idempotency.js";
import { FirestoreRestClient } from "../firestore/client.js";
import { createAuditEvent } from "../audit.js";
import { httpError, requireDocumentId, requireString } from "../phase7/validation.js";
import { parseDeliveryDecision, parseDeliveryStage, parseKyc, parseLocation, parseRiderRegistration, parseDeliveryCompletion } from "./validation.js";
import { verifyRiderKycObject, verifyDeliveryProofObject } from "../storage/private-objects.js";
import {
  canonicalRiderUpgradePatch, isLegacyTn, legacyRiderMirror, legacyTimeLabel, normalizeLegacyOrder,
  normalizeMerchant, normalizeRider, phoneFromAuthEmail, toLegacyPhone, PUBLIC_STATUS_OF_LEGACY_STAGE, STAGE_TO_LEGACY
} from "../compat/legacy-schema.js";

const now = () => new Date();
const makeId = () => crypto.randomUUID().replaceAll("-", "");
const admin = user => ["admin", "super_admin"].includes(user?.role);
function actor(user) { if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required."); return user.uid; }
const run = (env, options, cb) => (options.runTransaction || runTransaction)(env, cb, options);
// Offer lifetime is server-configured. The default remains 20 seconds to match the
// approved dispatch policy; bounds mirror the Admin settings validator.
export function getOfferExpiry(timestamp, riderConfig = {}) {
  const configured = riderConfig?.offerTimeoutSeconds;
  const seconds = Number.isInteger(configured) && configured >= 10 && configured <= 120 ? configured : 20;
  return new Date(timestamp.getTime() + seconds * 1000);
}
const LIVE_STATUSES = ["offered", "accepted", "picked_up"];
const LOCATION_MIRROR_INTERVAL_MS = 20 * 1000; // legacy Rider App wrote riders/{uid}.lat/lng about every 20 s
const proofOptionalForLegacy = env => (env?.LEGACY_DELIVERY_PROOF || "optional") !== "required";

// Phase 13: rider assignment index. The parent document remains at the legacy path and
// mirrors the first assignment's deliveryId/status for older readers. New code uses
// `assignments` so one rider can hold multiple live deliveries safely.
function assignmentEntries(index) {
  if (index?.assignments && typeof index.assignments === "object") return { ...index.assignments };
  return index?.deliveryId ? { [index.deliveryId]: { deliveryId: index.deliveryId, riderUid: index.riderUid, status: index.status || "offered", createdAt: index.createdAt || null } } : {};
}
function writeAssignmentIndex(tx, path, riderUid, entries, timestamp) {
  const live = Object.values(entries).filter(x => x && x.deliveryId);
  if (!live.length) { tx.delete(path); return; }
  const first = live[0];
  tx.set(path, { schemaVersion: 2, riderUid, assignments: entries, activeCount: live.length, deliveryId: first.deliveryId, status: first.status, createdAt: first.createdAt || timestamp, updatedAt: timestamp });
}
function setAssignmentStatus(entries, deliveryId, status, timestamp) {
  if (entries[deliveryId]) entries[deliveryId] = { ...entries[deliveryId], status, updatedAt: timestamp };
}

// =====================================================================================================================
// Rider identity — ONE lifecycle. Canonical `status` is authoritative; approvalStatus/active/isOnline/name/authUid are
// server-written mirrors so the legacy Rider App, legacy rules and legacy admin panel keep working unchanged.
// =====================================================================================================================
export async function registerRider(env, user, body, options = {}) {
  const uid = actor(user); const input = parseRiderRegistration(body);
  return run(env, options, async tx => {
    const path = `riders/${uid}`; const existing = await tx.get(path);
    const view = normalizeRider(existing, uid);
    // Phase 11: a SUSPENDED (blocked) rider can no longer wipe the block by re-registering. Only a rejected rider may re-apply.
    if (view && view.status !== "rejected") throw httpError(409, "RIDER_ALREADY_REGISTERED", "A rider profile already exists.");
    const timestamp = now();
    const rider = { schemaVersion: 1, riderUid: uid, ...input, ...(input.profile || {}), status: "pending_verification", online: false, verification: { status: "not_submitted", documents: [], submittedAt: null, reviewedAt: null, reviewedBy: null }, updatedAt: timestamp };
    // createdAt is never re-written for an existing document: a decoded Timestamp is an ISO string and would change type.
    if (!existing) rider.createdAt = timestamp;
    Object.assign(rider, legacyRiderMirror({ status: "pending_verification", online: false }), { name: input.displayName, authUid: uid });
    if (existing) tx.update(path, rider); else tx.create(path, rider);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "customer", action: "rider.register", targetType: "rider", targetId: uid, metadata: { vehicleType: input.vehicleType } });
    const summary = { riderUid: uid, status: rider.status, verification: rider.verification.status };
    return { status: 201, rider: summary, body: { ok: true, rider: summary } };
  });
}

export async function updateRiderPushToken(env, user, body, options = {}) {
  const uid = actor(user);
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => key !== "token")) {
    throw httpError(400, "INVALID_PUSH_TOKEN", "Only a push token may be supplied.");
  }
  const token = body.token;
  if (token !== null && (typeof token !== "string" || token.length < 20 || token.length > 4096 || /\s/.test(token))) {
    throw httpError(400, "INVALID_PUSH_TOKEN", "A valid push token or null is required.");
  }
  return run(env, options, async tx => {
    const path = `riders/${uid}`;
    const rider = await tx.get(path);
    if (!rider) throw httpError(404, "RIDER_NOT_FOUND", "Rider profile was not found.");
    const view = normalizeRider(rider, uid);
    if (view.status !== "active" && view.status !== "pending_verification") {
      throw httpError(409, "RIDER_NOT_ELIGIBLE", "This rider account cannot register push notifications.");
    }
    const timestamp = now();
    tx.update(path, { fcmToken: token, fcmTokenUpdatedAt: timestamp, updatedAt: timestamp });
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "rider", action: token ? "rider.push_token.register" : "rider.push_token.remove", targetType: "rider", targetId: uid });
    return { ok: true, registered: Boolean(token) };
  });
}

export async function getRiderProfile(env, user, options = {}) {
  const uid = actor(user);
  const getDocument = options.getDocument || (path => (options.client || new FirestoreRestClient(env, options)).get(path));
  const view = normalizeRider(await getDocument(`riders/${uid}`), uid);
  if (!view) throw httpError(404, "RIDER_NOT_FOUND", "Rider profile was not found.");
  return { ok: true, rider: { riderUid: uid, status: view.status, online: view.online, verification: view.verificationStatus, source: view.source, loginLinked: view.hasLogin, drift: view.drift } };
}

export async function submitRiderKyc(env, user, body, options = {}) {
  const uid = actor(user); const documents = parseKyc(body, uid);
  await Promise.all(documents.map(doc => verifyRiderKycObject(env, doc.storagePath, uid, options)));
  return run(env, options, async tx => {
    const path = `riders/${uid}`; const rider = await tx.get(path);
    if (!rider) throw httpError(404, "RIDER_NOT_FOUND", "Rider profile was not found.");
    const view = normalizeRider(rider, uid);
    if (!["pending_verification", "rejected"].includes(view.status)) throw httpError(409, "INVALID_RIDER_STATE", "KYC cannot be submitted in the current state.");
    const timestamp = now();
    const upgrade = view.source === "legacy" ? canonicalRiderUpgradePatch(rider, uid, timestamp) : {};
    const mirror = legacyRiderMirror({ status: "verification_submitted", online: false });
    tx.update(path, { ...upgrade, status: "verification_submitted", online: false, ...mirror, verification: { status: "submitted", documents, submittedAt: timestamp, reviewedAt: null, reviewedBy: null, source: "storage_kyc" }, updatedAt: timestamp });
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "rider", action: "rider.kyc.submit", targetType: "rider", targetId: uid, metadata: { documentCount: documents.length } });
    return { riderUid: uid, status: "verification_submitted" };
  });
}

export async function reviewRiderKyc(env, user, riderUid, body, options = {}) {
  const uid = actor(user); if (!admin(user)) throw httpError(403, "ADMIN_ONLY", "Admin access is required.");
  requireDocumentId(riderUid, "riderUid");
  if (!body || !["approve", "reject"].includes(body.decision) || Object.keys(body).some(k => !["decision", "reason"].includes(k))) throw httpError(400, "INVALID_REVIEW", "Review decision must be approve or reject.");
  const reason = body.reason == null ? null : requireString(body.reason, "reason", { min: 3, max: 240 });
  if (body.decision === "reject" && !reason) throw httpError(400, "REJECTION_REASON_REQUIRED", "A reason is required when rejecting KYC.");
  // Phase 12: "meaningful" = at least 5 characters including at least 3 letters/digits (any script), so "...", "abc" or "!!!!!" are refused.
  if (body.decision === "reject" && (reason.length < 5 || (reason.match(/[\p{L}\p{N}]/gu) || []).length < 3)) throw httpError(400, "REJECTION_REASON_REQUIRED", "Give a specific rejection reason (at least 5 characters).");
  return run(env, options, async tx => {
    const path = `riders/${riderUid}`; const rider = await tx.get(path);
    if (!rider) throw httpError(404, "RIDER_NOT_FOUND", "Rider profile was not found.");
    const view = normalizeRider(rider, riderUid);
    const approve = body.decision === "approve";
    // Evidence: canonical riders must have submitted Storage KYC. Legacy self-sign-ups are reviewable only when their
    // legacy evidence (profile photo on the rider doc + riders/{uid}/docs/nidFront) exists.
    let legacyEvidence = false;
    if (view.source === "legacy") {
      const nid = await tx.get(`riders/${riderUid}/docs/nidFront`);
      legacyEvidence = Boolean(rider.photo && nid?.data);
    }
    const counter = approve && !rider.riderCode ? await tx.get("config/riderCounter") : null;
    const awaiting = view.source === "canonical" ? rider.verification?.status === "submitted" : view.status === "pending_verification";
    if (!awaiting || (approve && view.source === "legacy" && !legacyEvidence)) throw httpError(409, "KYC_NOT_SUBMITTED", "Rider KYC is not awaiting review.");
    const timestamp = now(); const status = approve ? "active" : "rejected";
    const upgrade = view.source === "legacy" ? canonicalRiderUpgradePatch(rider, riderUid, timestamp) : {};
    const prior = view.source === "legacy" ? {} : (rider.verification || {});
    const patch = {
      ...upgrade, status, online: false, ...legacyRiderMirror({ status, online: false }),
      verification: { ...prior, status: approve ? "approved" : "rejected", reviewedAt: timestamp, reviewedBy: uid, rejectionReason: reason, source: view.source === "legacy" ? "legacy_kyc_review" : (prior.source || "storage_kyc") },
      updatedAt: timestamp
    };
    if (approve) {
      patch.approvedAt = timestamp;
      if (!rider.riderCode) { const next = counter?.next || 10001; patch.riderCode = String(next); tx.set("config/riderCounter", { next: next + 1 }); }
    }
    tx.update(path, patch);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role, action: `rider.kyc.${body.decision}`, targetType: "rider", targetId: riderUid, metadata: { source: view.source, reason: approve ? null : reason, riderCode: approve ? patch.riderCode ?? rider.riderCode ?? null : null } });
    return { riderUid, status, verificationStatus: approve ? "approved" : "rejected" };
  });
}

export async function setRiderAvailability(env, user, online, options = {}) {
  const uid = actor(user); if (typeof online !== "boolean") throw httpError(400, "INVALID_ONLINE_STATUS", "online must be a boolean.");
  return run(env, options, async tx => {
    const rider = await tx.get(`riders/${uid}`); if (!rider) throw httpError(404, "RIDER_NOT_FOUND", "Rider profile was not found.");
    const view = normalizeRider(rider, uid);
    const presencePath = `riderPresence/${uid}`; const presence = await tx.get(presencePath);
    if (online && (view.status !== "active" || !view.hasLogin)) throw httpError(403, "RIDER_NOT_APPROVED", "Only approved riders can go online.");
    const timestamp = now();
    const upgrade = view.source === "legacy" ? canonicalRiderUpgradePatch(rider, uid, timestamp) : {};
    tx.update(`riders/${uid}`, { ...upgrade, online, isOnline: online, lastLocationUpdate: timestamp, updatedAt: timestamp });
    const next = { schemaVersion: 1, riderUid: uid, online, updatedAt: timestamp, locationUpdatedAt: online ? (presence?.locationUpdatedAt || null) : null, location: online ? (presence?.location || null) : null, expiresAt: online ? (presence?.expiresAt || null) : new Date(timestamp.getTime() + 10 * 60 * 1000) };
    if (presence) tx.update(presencePath, next); else tx.create(presencePath, next);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "rider", action: online ? "rider.online" : "rider.offline", targetType: "rider", targetId: uid, metadata: {} });
    return { riderUid: uid, online };
  });
}

export async function updateRiderLocation(env, user, body, options = {}) {
  const uid = actor(user); const location = parseLocation(body);
  return run(env, options, async tx => {
    const rider = await tx.get(`riders/${uid}`); const view = normalizeRider(rider, uid);
    if (!view || view.status !== "active") throw httpError(403, "RIDER_NOT_ACTIVE", "Only approved riders can update location.");
    if (!view.online) throw httpError(409, "RIDER_OFFLINE", "Go online before sending live location.");
    const timestamp = now(); const path = `riderPresence/${uid}`; const existing = await tx.get(path);
    if (existing?.locationUpdatedAt && timestamp.getTime() - Date.parse(existing.locationUpdatedAt) < 3000) throw httpError(429, "LOCATION_RATE_LIMITED", "Location updates must be at least 3 seconds apart.");
    const data = { schemaVersion: 1, riderUid: uid, online: true, location, locationUpdatedAt: timestamp, updatedAt: timestamp, expiresAt: new Date(timestamp.getTime() + 10 * 60 * 1000) };
    if (existing) tx.update(path, data); else tx.create(path, data);
    // Legacy admin map reads riders/{uid}.lat/lng. Mirror at the legacy cadence only.
    const lastMirror = Date.parse(rider.lastLocationUpdate);
    if (!Number.isFinite(lastMirror) || timestamp.getTime() - lastMirror >= LOCATION_MIRROR_INTERVAL_MS) {
      const upgrade = view.source === "legacy" ? canonicalRiderUpgradePatch(rider, uid, timestamp) : {};
      tx.update(`riders/${uid}`, { ...upgrade, lat: location.latitude, lng: location.longitude, lastLocationUpdate: timestamp });
    }
    return { accepted: true, locationUpdatedAt: timestamp };
  });
}

// =====================================================================================================================
// Dispatch — supports BOTH order kinds with ONE lock per order and optional Idempotency-Key replay.
//   { merchantOrderId, riderUid }   Phase 9 unified merchant order (merchant owner / orders.manage staff / admin)
//   { trackingNumber,  riderUid }   legacy parcel / anything / food delivery order orders/{CHV-XXXXXX} (admin only)
// =====================================================================================================================
async function resolveMerchantOrderTarget(tx, user, uid, merchantOrderId) {
  const merchantOrder = await tx.get(`merchantOrders/${merchantOrderId}`); if (!merchantOrder) throw httpError(404, "MERCHANT_ORDER_NOT_FOUND", "Merchant order was not found.");
  const merchantDoc = await tx.get(`merchants/${merchantOrder.merchantId}`); if (!merchantDoc) throw httpError(404, "MERCHANT_NOT_FOUND", "Merchant was not found.");
  const merchant = normalizeMerchant(merchantDoc, merchantOrder.merchantId);
  if (!admin(user) && merchant.ownerUid !== uid) {
    const staff = await tx.get(`merchantStaff/${merchantOrder.merchantId}_${uid}`);
    if (!staff?.active || !(staff.permissions || []).includes("orders.manage")) throw httpError(403, "DELIVERY_SCOPE_DENIED", "You cannot dispatch this merchant order.");
  }
  if (merchantOrder.status !== "accepted") throw httpError(409, "ORDER_NOT_READY_FOR_DISPATCH", "Merchant order must be accepted before dispatch.");
  return {
    source: "merchant_order", orderKey: `mo_${merchantOrderId}`, orderId: merchantOrder.orderId, merchantOrderId, trackingNumber: null,
    merchantId: merchantOrder.merchantId, branchId: merchantOrder.branchId, customerUid: merchantOrder.customerUid, legacyOrder: null
  };
}

async function resolveLegacyOrderTarget(tx, user, tn) {
  if (!admin(user)) throw httpError(403, "DELIVERY_SCOPE_DENIED", "Only an administrator can dispatch a legacy delivery order.");
  const raw = await tx.get(`orders/${tn}`); const order = normalizeLegacyOrder(raw, tn);
  if (!order) throw httpError(404, "LEGACY_ORDER_NOT_FOUND", "Legacy delivery order was not found.");
  if (order.publicStatus !== "Order Received") throw httpError(409, "ORDER_NOT_READY_FOR_DISPATCH", `A legacy order that is "${order.publicStatus}" cannot be dispatched.`);
  return {
    source: "legacy_order", orderKey: order.orderKey, orderId: tn, merchantOrderId: null, trackingNumber: tn,
    merchantId: null, branchId: null, customerUid: order.ownerUid, legacyOrder: { ...order, raw }
  };
}

/** Is a live-looking delivery actually finished/cancelled/expired/reassigned? Reads only. */
async function staleReason(tx, delivery) {
  if (!delivery) return "DELIVERY_MISSING";
  if (!LIVE_STATUSES.includes(delivery.status)) return `DELIVERY_${String(delivery.status).toUpperCase()}`;
  if (delivery.status === "offered") { const expiry = Date.parse(delivery.assignment?.expiresAt); if (!Number.isFinite(expiry) || expiry <= Date.now()) return "OFFER_EXPIRED"; }
  if (delivery.source === "legacy_order") {
    const order = await tx.get(`orders/${delivery.trackingNumber}`);
    if (!order) return "LEGACY_ORDER_MISSING";
    if (["Cancelled", "Returned", "Delivered"].includes(order.status)) return `ORDER_${order.status.toUpperCase()}`;
    if (order.riderId && order.riderId !== delivery.riderUid) return "ORDER_REASSIGNED";
  }
  return null;
}

export async function dispatchDelivery(env, user, merchantOrderId, body, options = {}) {
  const uid = actor(user);
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(k => !["riderUid", "trackingNumber"].includes(k))) throw httpError(400, "FIELD_NOT_ALLOWED", "Only riderUid and (for legacy orders) trackingNumber may be supplied.");
  const trackingNumber = body.trackingNumber ?? null;
  if ((merchantOrderId == null) === (trackingNumber == null)) throw httpError(400, "DISPATCH_TARGET_REQUIRED", "Provide exactly one of merchantOrderId or trackingNumber.");
  if (merchantOrderId != null) requireDocumentId(merchantOrderId, "merchantOrderId");
  if (trackingNumber != null && !isLegacyTn(trackingNumber)) throw httpError(400, "INVALID_TRACKING_NUMBER", "trackingNumber must look like CHV-XXXXXX.");
  const riderUid = requireString(body.riderUid, "riderUid", { max: 128 }); const generatedDeliveryId = makeId();

  const core = async tx => {
    // ---- reads ------------------------------------------------------------------------------------------------
    const target = merchantOrderId != null ? await resolveMerchantOrderTarget(tx, user, uid, merchantOrderId) : await resolveLegacyOrderTarget(tx, user, trackingNumber);
    const initialDeliveryId = `auto_${merchantOrderId != null ? merchantOrderId : trackingNumber}`;
    const initialDelivery = await tx.get(`deliveries/${initialDeliveryId}`);
    const initialJob = await tx.get(`dispatchJobs/${initialDeliveryId}`);
    const reuseQueuedDelivery = initialDelivery?.status === "queued";
    const deliveryId = reuseQueuedDelivery ? initialDeliveryId : generatedDeliveryId;
    const rawRider = await tx.get(`riders/${riderUid}`); const riderView = normalizeRider(rawRider, riderUid);
    if (!riderView || riderView.status !== "active" || riderView.online !== true || !riderView.hasLogin) throw httpError(409, "RIDER_UNAVAILABLE", "Selected rider is not approved and online.");
    const activePath = `riderActiveAssignments/${riderUid}`; const active = await tx.get(activePath);
    const riderConfig = await tx.get("config/riderSystem");
    const configuredCapacity = Number(riderConfig?.maxActiveOrders);
    const maxActiveOrders = Number.isInteger(configuredCapacity) && configuredCapacity >= 1 && configuredCapacity <= 20 ? configuredCapacity : 1;
    const assignments = assignmentEntries(active);
    const staleAssignments = [];
    for (const [assignedId, assignment] of Object.entries(assignments)) {
      const previousRider = await tx.get(`deliveries/${assignedId}`);
      const reason = await staleReason(tx, previousRider);
      if (reason) staleAssignments.push({ deliveryId: assignedId, delivery: previousRider, reason });
    }
    for (const stale of staleAssignments) delete assignments[stale.deliveryId];
    if (Object.keys(assignments).length >= maxActiveOrders) throw httpError(409, "RIDER_BUSY", `Selected rider has reached the active order capacity (${maxActiveOrders}).`);
    const lockPath = `orderDeliveryLocks/${target.orderKey}`; const lock = await tx.get(lockPath);
    let supersede = null; // previous, no-longer-live delivery attached to this order
    if (lock?.deliveryId) {
      const previous = await tx.get(`deliveries/${lock.deliveryId}`);
      if (previous?.status === "delivered") throw httpError(409, "ORDER_ALREADY_DELIVERED", "This order has already been delivered.");
      const reason = await staleReason(tx, previous);
      if (!reason) throw httpError(409, "ORDER_ALREADY_DISPATCHED", "This order already has a live delivery assignment.");
      if (previous && LIVE_STATUSES.includes(previous.status)) supersede = { previous, reason };
    }
    // previous holder of the order (different rider) may still hold an active-assignment lock pointing at it
    let supersededRiderIndex = null;
    if (supersede && supersede.previous.riderUid !== riderUid) {
      const l = await tx.get(`riderActiveAssignments/${supersede.previous.riderUid}`);
      const entries = assignmentEntries(l);
      if (entries[supersede.previous.deliveryId]) { delete entries[supersede.previous.deliveryId]; supersededRiderIndex = { riderUid: supersede.previous.riderUid, entries }; }
    }
    // ---- writes -----------------------------------------------------------------------------------------------
    const timestamp = now();
    const delivery = {
      schemaVersion: 1, deliveryId, source: target.source, orderKey: target.orderKey, orderId: target.orderId, merchantOrderId: target.merchantOrderId, trackingNumber: target.trackingNumber,
      merchantId: target.merchantId, branchId: target.branchId, customerUid: target.customerUid ?? null, riderUid, status: "offered", stage: "offered",
      assignment: { offeredAt: timestamp, expiresAt: getOfferExpiry(timestamp, riderConfig), respondedAt: null, rejectionReason: null },
      pickup: { confirmedAt: null }, dropoff: { confirmedAt: null, proofStoragePath: null, recipientName: null }, createdAt: initialDelivery?.createdAt || timestamp, updatedAt: timestamp
    };
    if (reuseQueuedDelivery) tx.patch(`deliveries/${deliveryId}`, delivery); else tx.create(`deliveries/${deliveryId}`, delivery);
    if (["needs_candidate", "waiting_admin"].includes(initialJob?.state)) tx.patch(`dispatchJobs/${initialDeliveryId}`, { state: "manual_assigned", currentRiderUid: riderUid, reason: "admin_manual_override", updatedAt: timestamp });
    const lockData = { schemaVersion: 1, orderKey: target.orderKey, source: target.source, deliveryId, riderUid, status: "offered", updatedAt: timestamp };
    if (lock) tx.update(lockPath, lockData); else tx.create(lockPath, { ...lockData, createdAt: timestamp });
    if (supersede) {
      tx.update(`deliveries/${supersede.previous.deliveryId}`, { status: supersede.reason === "OFFER_EXPIRED" ? "expired" : "cancelled", stage: supersede.reason === "OFFER_EXPIRED" ? "expired" : "cancelled", updatedAt: timestamp });
      if (supersededRiderIndex) writeAssignmentIndex(tx, `riderActiveAssignments/${supersededRiderIndex.riderUid}`, supersededRiderIndex.riderUid, supersededRiderIndex.entries, timestamp);
    }
    const activeAssignment = { riderUid, deliveryId, status: "offered", createdAt: timestamp };
    for (const stale of staleAssignments) {
      if (stale.delivery && LIVE_STATUSES.includes(stale.delivery.status) && !(supersede && supersede.previous.deliveryId === stale.deliveryId)) {
        const closed = stale.reason === "OFFER_EXPIRED" ? "expired" : "cancelled";
        tx.update(`deliveries/${stale.deliveryId}`, { status: closed, stage: closed, assignment: { ...stale.delivery.assignment, respondedAt: timestamp }, updatedAt: timestamp });
        createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "merchant", action: `delivery.${closed}`, targetType: "delivery", targetId: stale.deliveryId, metadata: { reason: "stale_before_redispatch" } });
      }
    }
    assignments[deliveryId] = activeAssignment;
    writeAssignmentIndex(tx, activePath, riderUid, assignments, timestamp);
    if (target.legacyOrder) {
      // Legacy projection: exactly the fields the legacy admin "assign rider" button wrote, so every legacy screen keeps working.
      const riderPhone = toLegacyPhone(rawRider.phone) || String(rawRider.phone || "");
      tx.patch(`orders/${target.trackingNumber}`, { riderId: riderUid, riderName: String(rawRider.name || rawRider.displayName || "Rider").slice(0, 120), riderPhone, riderAssignedAt: timestamp, riderAssignedBy: user.email || uid, riderStage: "ASSIGNED", updatedAt: timestamp });
      tx.create(`orders/${target.trackingNumber}/statusHistory/${makeId()}`, { stage: "ASSIGNED", by: uid, role: "admin", at: timestamp, source: "api_phase11" });
    }
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "merchant", action: "delivery.dispatch", targetType: "delivery", targetId: deliveryId, metadata: { source: target.source, merchantOrderId: target.merchantOrderId, trackingNumber: target.trackingNumber, riderUid } });
    const summary = { deliveryId, merchantOrderId: target.merchantOrderId, trackingNumber: target.trackingNumber, source: target.source, riderUid, status: "offered" };
    return { status: 201, delivery: summary, body: { ok: true, delivery: summary } };
  };

  if (options.idempotency) {
    const { key, requestHash } = options.idempotency;
    return (options.runIdempotent || runIdempotent)(env, { scope: `delivery.dispatch:${uid}`, key, requestHash, actorUid: uid }, core, options);
  }
  return run(env, options, core);
}

// =====================================================================================================================
// Rider actions — accept / reject / stage / pickup / complete.  One shared transaction skeleton so the order lock, the
// rider lock and the legacy projection are always handled together.
// =====================================================================================================================
async function loadDeliveryContext(tx, uid, deliveryId, { withConfig = false } = {}) {
  const path = `deliveries/${deliveryId}`; const delivery = await tx.get(path);
  if (!delivery) throw httpError(404, "DELIVERY_NOT_FOUND", "Delivery was not found.");
  if (delivery.riderUid !== uid) throw httpError(403, "DELIVERY_SCOPE_DENIED", "This delivery is not assigned to you.");
  const riderLock = await tx.get(`riderActiveAssignments/${uid}`);
  const riderAssignments = assignmentEntries(riderLock);
  const orderLock = delivery.orderKey ? await tx.get(`orderDeliveryLocks/${delivery.orderKey}`) : null;
  let legacy = null;
  if (delivery.source === "legacy_order") {
    legacy = { tn: delivery.trackingNumber, order: await tx.get(`orders/${delivery.trackingNumber}`), tracking: await tx.get(`tracking/${delivery.trackingNumber}`), config: withConfig ? await tx.get("config/riderSystem") : null };
  }
  return { path, delivery, riderAssignments, riderLock: riderAssignments[deliveryId] ? riderLock : null, orderLock: orderLock?.deliveryId === deliveryId ? orderLock : null, legacy };
}

function legacyStale(ctx) {
  if (!ctx.legacy) return null;
  const { order } = ctx.legacy;
  if (!order) return "LEGACY_ORDER_MISSING";
  if (["Cancelled", "Returned"].includes(order.status)) return "ORDER_CANCELLED";
  if (order.status === "Delivered") return "ORDER_ALREADY_DELIVERED";
  if (order.riderId && order.riderId !== ctx.delivery.riderUid) return "ORDER_REASSIGNED";
  return null;
}

/** Terminal bookkeeping shared by reject / expire / cancel / deliver. */
function releaseLocks(tx, ctx, uid, status, timestamp) {
  if (ctx.riderLock) { const entries = { ...ctx.riderAssignments }; delete entries[ctx.delivery.deliveryId]; writeAssignmentIndex(tx, `riderActiveAssignments/${uid}`, uid, entries, timestamp); }
  if (ctx.orderLock) tx.update(`orderDeliveryLocks/${ctx.delivery.orderKey}`, { status, updatedAt: timestamp });
}

/** Writes the legacy orders/tracking/statusHistory projection for one rider stage. */
function projectLegacyStage(tx, ctx, uid, stage, timestamp, extra = {}) {
  if (!ctx.legacy) return;
  const { tn, order, tracking } = ctx.legacy; const legacyStage = STAGE_TO_LEGACY[stage];
  const publicStatus = PUBLIC_STATUS_OF_LEGACY_STAGE[legacyStage];
  const patch = { riderStage: legacyStage, [`stageTimes.${legacyStage}`]: timestamp, updatedAt: timestamp, ...extra };
  if (publicStatus) patch.status = publicStatus;
  tx.patch(`orders/${tn}`, patch);
  if (publicStatus) {
    const label = legacyTimeLabel(timestamp);
    if (tracking) tx.patch(`tracking/${tn}`, { status: publicStatus, updatedAt: timestamp, [`times.${publicStatus}`]: label });
    else tx.create(`tracking/${tn}`, { status: publicStatus, updatedAt: timestamp, times: { [publicStatus]: label } });
  }
  tx.create(`orders/${tn}/statusHistory/${makeId()}`, { stage: legacyStage, by: uid, role: "rider", at: timestamp, source: "api_phase11" });
}

function closeStale(tx, ctx, uid, reason, timestamp) {
  tx.update(ctx.path, { status: "cancelled", stage: "cancelled", cancelReason: reason, updatedAt: timestamp });
  releaseLocks(tx, ctx, uid, "cancelled", timestamp);
  createAuditEvent(tx, { actorUid: uid, actorRole: "rider", action: "delivery.cancelled", targetType: "delivery", targetId: ctx.delivery.deliveryId, metadata: { reason } });
  return { status: 409, body: { ok: false, error: { code: reason, message: "This delivery is no longer active." }, deliveryId: ctx.delivery.deliveryId, deliveryStatus: "cancelled" } };
}

export async function decideDelivery(env, user, deliveryId, body, options = {}) {
  const uid = actor(user); requireDocumentId(deliveryId, "deliveryId"); const decision = parseDeliveryDecision(body);
  return run(env, options, async tx => {
    const ctx = await loadDeliveryContext(tx, uid, deliveryId); const { delivery } = ctx; const path = ctx.path;
    if (delivery.status !== "offered") throw httpError(409, "INVALID_DELIVERY_STATE", "This assignment is no longer awaiting a response.");
    const dispatchJobPath = `dispatchJobs/${deliveryId}`;
    const dispatchJob = await tx.get(dispatchJobPath);
    const timestamp = now();
    const stale = legacyStale(ctx); if (stale) return closeStale(tx, ctx, uid, stale, timestamp);
    if (delivery.assignment?.expiresAt && Date.parse(delivery.assignment.expiresAt) <= timestamp.getTime()) {
      tx.update(path, { status: "expired", stage: "expired", assignment: { ...delivery.assignment, respondedAt: timestamp }, updatedAt: timestamp });
      releaseLocks(tx, ctx, uid, "expired", timestamp); projectLegacyStage(tx, ctx, uid, "expired", timestamp);
      const retryJob = { schemaVersion: 1, deliveryId, source: delivery.source || null, orderKey: delivery.orderKey || null, previousRiderUid: uid, state: "needs_candidate", reason: "offer_timeout", attempt: Number(dispatchJob?.attempt || 0) + 1, createdAt: dispatchJob?.createdAt || timestamp, updatedAt: timestamp };
      if (dispatchJob) tx.set(dispatchJobPath, retryJob); else tx.create(dispatchJobPath, retryJob);
      createAuditEvent(tx, { actorUid: user.uid, actorRole: user.role || "rider", action: "delivery.expired", targetType: "delivery", targetId: deliveryId, metadata: {} });
      return { deliveryId, status: "expired" };
    }
    if (decision.decision === "accept") {
      tx.update(path, { status: "accepted", stage: "accepted", assignment: { ...delivery.assignment, respondedAt: timestamp }, updatedAt: timestamp });
      if (ctx.riderLock) { const entries = { ...ctx.riderAssignments }; setAssignmentStatus(entries, deliveryId, "accepted", timestamp); writeAssignmentIndex(tx, `riderActiveAssignments/${uid}`, uid, entries, timestamp); }
      if (ctx.orderLock) tx.update(`orderDeliveryLocks/${delivery.orderKey}`, { status: "accepted", updatedAt: timestamp });
      projectLegacyStage(tx, ctx, uid, "accepted", timestamp);
    } else {
      tx.update(path, { status: "rejected", stage: "rejected", assignment: { ...delivery.assignment, respondedAt: timestamp, rejectionReason: decision.reason }, updatedAt: timestamp });
      releaseLocks(tx, ctx, uid, "rejected", timestamp); projectLegacyStage(tx, ctx, uid, "rejected", timestamp);
      const retryJob = { schemaVersion: 1, deliveryId, source: delivery.source || null, orderKey: delivery.orderKey || null, previousRiderUid: uid, state: "needs_candidate", reason: "rider_rejected", attempt: Number(dispatchJob?.attempt || 0) + 1, createdAt: dispatchJob?.createdAt || timestamp, updatedAt: timestamp };
      if (dispatchJob) tx.set(dispatchJobPath, retryJob); else tx.create(dispatchJobPath, retryJob);
    }
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "rider", action: `delivery.${decision.decision}`, targetType: "delivery", targetId: deliveryId, metadata: {} });
    return { deliveryId, status: decision.decision === "accept" ? "accepted" : "rejected" };
  });
}

/** Fine-grained progress that the legacy Rider App shows: accepted -> going_to_pickup -> arrived_pickup, and picked_up -> going_to_customer. */
export async function reportDeliveryStage(env, user, deliveryId, body, options = {}) {
  const uid = actor(user); requireDocumentId(deliveryId, "deliveryId"); const { stage } = parseDeliveryStage(body);
  return run(env, options, async tx => {
    const ctx = await loadDeliveryContext(tx, uid, deliveryId); const { delivery } = ctx; const timestamp = now();
    const currentStage = delivery.stage || delivery.status;
    const preOrder = ["accepted", "going_to_pickup", "arrived_pickup"];
    const valid = (preOrder.includes(stage) && delivery.status === "accepted" && preOrder.indexOf(stage) === preOrder.indexOf(currentStage) + 1)
      || (stage === "going_to_customer" && delivery.status === "picked_up" && currentStage === "picked_up");
    if (!valid) throw httpError(409, "INVALID_DELIVERY_STAGE", `Cannot move from ${currentStage} to ${stage}.`);
    const stale = legacyStale(ctx); if (stale) return closeStale(tx, ctx, uid, stale, timestamp);
    tx.update(ctx.path, { stage, updatedAt: timestamp });
    projectLegacyStage(tx, ctx, uid, stage, timestamp);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "rider", action: `delivery.stage.${stage}`, targetType: "delivery", targetId: deliveryId, metadata: {} });
    return { deliveryId, status: delivery.status, stage };
  });
}

async function riderDeliveryAction(env, user, deliveryId, action, payload, options = {}) {
  const uid = actor(user); requireDocumentId(deliveryId, "deliveryId");
  return run(env, options, async tx => {
    const ctx = await loadDeliveryContext(tx, uid, deliveryId, { withConfig: action === "complete" });
    const { delivery } = ctx; const path = ctx.path; const timestamp = now();
    if (action === "pickup" && delivery.status !== "accepted") throw httpError(409, "INVALID_DELIVERY_STATE", "Only an accepted delivery can be picked up.");
    if (action === "complete" && delivery.status !== "picked_up") throw httpError(409, "INVALID_DELIVERY_STATE", "Only a picked-up delivery can be completed.");
    const stale = legacyStale(ctx); if (stale) return closeStale(tx, ctx, uid, stale, timestamp);
    if (action === "pickup") {
      tx.update(path, { status: "picked_up", stage: "picked_up", pickup: { confirmedAt: timestamp }, updatedAt: timestamp });
      if (ctx.riderLock) { const entries = { ...ctx.riderAssignments }; setAssignmentStatus(entries, deliveryId, "picked_up", timestamp); writeAssignmentIndex(tx, `riderActiveAssignments/${uid}`, uid, entries, timestamp); }
      if (ctx.orderLock) tx.update(`orderDeliveryLocks/${delivery.orderKey}`, { status: "picked_up", updatedAt: timestamp });
      projectLegacyStage(tx, ctx, uid, "picked_up", timestamp);
    } else {
      const proofOptional = delivery.source === "legacy_order" && proofOptionalForLegacy(env);
      const { recipientName, proofStoragePath } = parseDeliveryCompletion(payload, { proofOptional });
      if (proofStoragePath) {
        if (!proofStoragePath.startsWith(`delivery-proof/${deliveryId}/`)) throw httpError(400, "INVALID_PROOF_PATH", "Proof must use the delivery's private storage path.");
        await verifyDeliveryProofObject(env, proofStoragePath, deliveryId, uid, options);
      }
      tx.update(path, { status: "delivered", stage: "delivered", dropoff: { confirmedAt: timestamp, proofStoragePath: proofStoragePath ?? null, recipientName: recipientName ?? null, proofMode: proofStoragePath ? "storage_proof" : "legacy_none" }, updatedAt: timestamp });
      releaseLocks(tx, ctx, uid, "delivered", timestamp);
      // riderFee: same value the legacy rules allowed (config/riderSystem.perDelivery), now computed by the server.
      const perDelivery = Number(ctx.legacy?.config?.perDelivery);
      projectLegacyStage(tx, ctx, uid, "delivered", timestamp, Number.isFinite(perDelivery) && perDelivery > 0 ? { riderFee: perDelivery } : {});
    }
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "rider", action: `delivery.${action}`, targetType: "delivery", targetId: deliveryId, metadata: {} });
    return { deliveryId, status: action === "pickup" ? "picked_up" : "delivered" };
  });
}
export const confirmPickup = (env, user, id, options = {}) => riderDeliveryAction(env, user, id, "pickup", {}, options);
export const confirmDelivery = (env, user, id, body, options = {}) => riderDeliveryAction(env, user, id, "complete", body, options);

// =====================================================================================================================
// Tracking — one endpoint, two order kinds.
// =====================================================================================================================
function locationFor(presence) {
  const ageMs = presence?.locationUpdatedAt ? Date.now() - Date.parse(presence.locationUpdatedAt) : Infinity;
  if (presence?.online === true && presence.location && ageMs >= 0 && ageMs <= 120000) return { ...presence.location, updatedAt: presence.locationUpdatedAt };
  return null;
}

async function deliveriesFor(listCollection, getDocument, orderId, { includeLocation }) {
  const rows = await listCollection("deliveries", { filters: [{ field: "orderId", op: "EQUAL", value: orderId }] });
  const out = [];
  for (const d of rows.filter(row => row.orderId === orderId)) {
    const item = { deliveryId: d.deliveryId, status: d.status, stage: d.stage || d.status, updatedAt: d.updatedAt, location: null };
    if (includeLocation && ["accepted", "picked_up"].includes(d.status)) item.location = locationFor(await getDocument(`riderPresence/${d.riderUid}`));
    out.push(item);
  }
  return out;
}

async function getLegacyTracking(user, tn, getDocument, listCollection) {
  const uid = user.uid;
  const raw = await getDocument(`orders/${tn}`); const order = normalizeLegacyOrder(raw, tn);
  // 404 (not 403) for everything the caller may not see: a tracking number must not be an existence oracle.
  const notFound = () => httpError(404, "ORDER_NOT_FOUND", "Order was not found.");
  if (!order) throw notFound();
  let access = null;
  if (admin(user)) access = "admin";
  else if (order.merchantUid === uid) access = "merchant";
  else if (order.ownerUid && order.ownerUid === uid) access = "owner";
  else if (order.foodOrderId) { const food = await getDocument(`foodOrders/${order.foodOrderId}`); if (food?.customerUid === uid) access = "owner"; }
  if (!access) {
    const phone = phoneFromAuthEmail(user.email, "customer");
    // Pre-Phase-11 customer parcels carry no owner uid; the customer's phone-derived login is the only link. That identity is
    // not OTP-verified, so this binding yields status only — never a live rider location.
    if (phone && order.ownerPhone && phone === order.ownerPhone) access = "phone_match";
  }
  if (!access) throw notFound();
  const tracking = await getDocument(`tracking/${tn}`);
  const deliveries = await deliveriesFor(listCollection, getDocument, tn, { includeLocation: access !== "phone_match" });
  return { orderId: tn, kind: "legacy_order", trackingNumber: tn, status: tracking?.status || order.publicStatus, times: tracking?.times || {}, updatedAt: tracking?.updatedAt || null, access, deliveries };
}

export async function getCustomerTracking(env, user, orderId, options = {}) {
  const uid = actor(user); requireDocumentId(orderId, "orderId");
  const client = options.client || (options.getDocument && options.listCollection ? null : new FirestoreRestClient(env, options));
  const getDocument = options.getDocument || (path => client.get(path));
  const listCollection = options.listCollection || ((path, query) => client.list(path, query));
  if (isLegacyTn(orderId)) return getLegacyTracking(user, orderId, getDocument, listCollection);
  const order = await getDocument(`orders/${orderId}`);
  if (!order) throw httpError(404, "ORDER_NOT_FOUND", "Order was not found.");
  if (order.customerUid !== uid && !admin(user)) throw httpError(403, "ORDER_SCOPE_DENIED", "You cannot view this order's tracking.");
  return { orderId, kind: "order", deliveries: await deliveriesFor(listCollection, getDocument, orderId, { includeLocation: true }) };
}

export async function listRiderAssignments(env, user, options = {}) {
  const uid = actor(user);
  const client = options.client || (options.listCollection && options.getDocument ? null : new FirestoreRestClient(env, options));
  const list = options.listCollection || ((path, query) => client.list(path, query));
  const get = options.getDocument || (path => client.get(path));
  const rows = await list("deliveries", { filters: [{ field: "riderUid", op: "EQUAL", value: uid }], pageSize: 100 });
  const assignments = [];
  for (const row of rows.filter(item => item.riderUid === uid && ["offered", "accepted", "picked_up"].includes(item.status))) {
    const source = row.source || "merchant_order";
    let order = null;
    if (source === "legacy_order" && row.trackingNumber) {
      const raw = await get(`orders/${row.trackingNumber}`);
      const normalized = normalizeLegacyOrder(raw, row.trackingNumber);
      if (normalized && normalized.riderId === uid) {
        order = {
          id: row.deliveryId, deliveryId: row.deliveryId, tn: row.trackingNumber,
          type: normalized.legacyType === "food" ? "food" : normalized.legacyType === "order" ? "order" : "parcel",
          status: normalized.publicStatus, riderStage: ({ offered: "ASSIGNED", accepted: "ACCEPTED", going_to_pickup: "GOING_TO_PICKUP", arrived_pickup: "ARRIVED_PICKUP", picked_up: "PICKED_UP", going_to_customer: "GOING_TO_CUSTOMER" })[row.stage || row.status] || "ASSIGNED",
          vendor: normalized.pickup.name || "", from: raw.from || "", pickup: normalized.pickup.address || "",
          customerName: normalized.dropoff.name || "", name: raw.name || "", drop: normalized.dropoff.address || "",
          addr: raw.addr || "", address: raw.address || "", phone: raw.phone || "", customerPhone: normalized.dropoff.phone || "",
          cod: normalized.cod, product: raw.product || "", ptype: raw.ptype || "", hasVoice: Boolean(raw.hasVoice), photoCount: Number(raw.photoCount) || 0,
          deliveryCharge: Number(raw.deliveryCharge ?? raw.deliveryFee ?? raw.charge) || 0,
          riderAssignedAt: row.assignment?.offeredAt || row.createdAt || null, offerExpiresAt: row.assignment?.expiresAt || null, createdAt: normalized.createdAt || row.createdAt || null,
          updatedAt: row.updatedAt || null, source, orderId: row.orderId
        };
      }
    } else if (source === "merchant_order" && row.orderId && row.merchantOrderId) {
      const [canonical, merchantOrder] = await Promise.all([get(`orders/${row.orderId}`), get(`merchantOrders/${row.merchantOrderId}`)]);
      if (canonical && merchantOrder && canonical.orderId === row.orderId && merchantOrder.orderId === row.orderId && merchantOrder.merchantId === row.merchantId) {
        const [merchant, branch] = await Promise.all([get(`merchants/${merchantOrder.merchantId}`), get(`branches/${merchantOrder.branchId}`)]);
        const address = canonical.deliveryAddress || {};
        const branchAddress = branch?.address;
        const pickupAddress = typeof branchAddress === "string" ? branchAddress : (branchAddress?.addressLine || branchAddress?.formattedAddress || "");
        order = {
          id: row.deliveryId, deliveryId: row.deliveryId, tn: row.orderId, type: canonical.orderType === "food" ? "food" : "parcel",
          status: ({ offered: "Order Received", accepted: "Order Received", going_to_pickup: "Order Received", arrived_pickup: "Order Received", picked_up: "Picked Up", going_to_customer: "On the Way" })[row.stage || row.status] || "Order Received",
          riderStage: ({ offered: "ASSIGNED", accepted: "ACCEPTED", going_to_pickup: "GOING_TO_PICKUP", arrived_pickup: "ARRIVED_PICKUP", picked_up: "PICKED_UP", going_to_customer: "GOING_TO_CUSTOMER" })[row.stage || row.status] || "ASSIGNED",
          vendor: merchant?.name || merchant?.displayName || "Merchant", pickup: pickupAddress,
          customerName: address.recipientName || "", drop: address.addressLine || "", customerPhone: address.phone || "",
          cod: canonical.paymentMethod === "cod" ? Number(canonical.pricing?.totalBeforeDeliveryFee) || 0 : 0,
          product: (merchantOrder.items || []).map(item => `${item.quantity}× ${item.productName}`).join(", "),
          deliveryCharge: Number(canonical.pricing?.deliveryFee) || 0, riderAssignedAt: row.assignment?.offeredAt || row.createdAt || null, offerExpiresAt: row.assignment?.expiresAt || null,
          createdAt: canonical.createdAt || row.createdAt || null, updatedAt: row.updatedAt || null,
          source, orderId: row.orderId, merchantOrderId: row.merchantOrderId
        };
      }
    }
    if (order) assignments.push({ deliveryId: row.deliveryId, orderId: row.orderId, merchantOrderId: row.merchantOrderId ?? null, trackingNumber: row.trackingNumber ?? null, source, status: row.status, stage: row.stage || row.status, createdAt: row.createdAt, updatedAt: row.updatedAt, order });
  }
  return { assignments };
}

// =====================================================================================================================
// Admin legacy-order status control. All mutations share the delivery/order locks and legacy tracking projection.
// Admins may cancel at any point, but cannot mark an order Delivered: that requires the rider completion flow.
// =====================================================================================================================
export async function updateLegacyOrderStatus(env, user, trackingNumber, body, options = {}) {
  const uid = actor(user);
  if (!admin(user)) throw httpError(403, "ADMIN_ONLY", "Admin access is required.");
  if (!isLegacyTn(trackingNumber)) throw httpError(400, "INVALID_TRACKING_NUMBER", "A valid legacy tracking number is required.");
  const allowed = ["Order Received", "Picked Up", "On the Way", "Dropped Off", "Cancelled"];
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(k => k !== "status") || !allowed.includes(body.status)) {
    throw httpError(400, "INVALID_ORDER_STATUS", "Choose a supported order status.");
  }
  const nextStatus = body.status;
  return run(env, options, async tx => {
    const orderPath = `orders/${trackingNumber}`;
    const raw = await tx.get(orderPath);
    const order = normalizeLegacyOrder(raw, trackingNumber);
    if (!order) throw httpError(404, "LEGACY_ORDER_NOT_FOUND", "Delivery order was not found.");
    const timestamp = now();
    const trackingPath = `tracking/${trackingNumber}`;
    const tracking = await tx.get(trackingPath);
    const lockPath = `orderDeliveryLocks/${order.orderKey}`;
    const orderLock = await tx.get(lockPath);
    const delivery = orderLock?.deliveryId ? await tx.get(`deliveries/${orderLock.deliveryId}`) : null;
    const riderLockPath = delivery?.riderUid ? `riderActiveAssignments/${delivery.riderUid}` : null;
    const riderLock = riderLockPath ? await tx.get(riderLockPath) : null;
    const riderAssignments = assignmentEntries(riderLock);

    if (nextStatus === "Cancelled") {
      if (["Delivered", "Returned"].includes(raw.status)) throw httpError(409, "ORDER_ALREADY_TERMINAL", "A delivered or returned order cannot be cancelled.");
      if (raw.status === "Cancelled" && (!delivery || !LIVE_STATUSES.includes(delivery.status))) return { ok: true, trackingNumber, status: "Cancelled", unchanged: true };
      if (delivery && LIVE_STATUSES.includes(delivery.status)) {
        tx.update(`deliveries/${delivery.deliveryId}`, { status: "cancelled", stage: "cancelled", cancelReason: "admin_cancelled", cancelledAt: timestamp, updatedAt: timestamp });
        if (riderAssignments[delivery.deliveryId]) { delete riderAssignments[delivery.deliveryId]; writeAssignmentIndex(tx, riderLockPath, delivery.riderUid, riderAssignments, timestamp); }
        createAuditEvent(tx, { actorUid: uid, actorRole: user.role, action: "delivery.cancelled", targetType: "delivery", targetId: delivery.deliveryId, metadata: { reason: "admin_cancelled", trackingNumber } });
      }
      if (orderLock) tx.update(lockPath, { status: "cancelled", updatedAt: timestamp });
      tx.patch(orderPath, { status: "Cancelled", cancelledBy: "admin", cancelledAt: timestamp, updatedAt: timestamp });
    } else if (nextStatus === "Order Received") {
      if (raw.status !== "Order Received" || (orderLock && LIVE_STATUSES.includes(orderLock.status))) throw httpError(409, "INVALID_ORDER_TRANSITION", "An order cannot be reset after dispatch or progress.");
      return { ok: true, trackingNumber, status: raw.status, unchanged: true };
    } else {
      if (!delivery || !LIVE_STATUSES.includes(delivery.status)) throw httpError(409, "ACTIVE_DELIVERY_REQUIRED", "An active rider delivery is required for this status.");
      if (nextStatus === "Picked Up") {
        if (!(delivery.status === "accepted" || delivery.status === "picked_up")) throw httpError(409, "INVALID_ORDER_TRANSITION", "The rider must accept the delivery before pickup can be recorded.");
        tx.update(`deliveries/${delivery.deliveryId}`, { status: "picked_up", stage: "picked_up", pickup: { ...(delivery.pickup || {}), confirmedAt: delivery.pickup?.confirmedAt || timestamp, confirmedByAdmin: uid }, updatedAt: timestamp });
        if (orderLock) tx.update(lockPath, { status: "picked_up", updatedAt: timestamp });
        if (riderAssignments[delivery.deliveryId]) { setAssignmentStatus(riderAssignments, delivery.deliveryId, "picked_up", timestamp); writeAssignmentIndex(tx, riderLockPath, delivery.riderUid, riderAssignments, timestamp); }
        tx.patch(orderPath, { status: nextStatus, riderStage: "PICKED_UP", "stageTimes.PICKED_UP": timestamp, updatedAt: timestamp });
      } else if (nextStatus === "On the Way") {
        if (delivery.status !== "picked_up" || !["picked_up", "going_to_customer"].includes(delivery.stage || delivery.status)) throw httpError(409, "INVALID_ORDER_TRANSITION", "The order must be picked up before it can be marked On the Way.");
        tx.update(`deliveries/${delivery.deliveryId}`, { stage: "going_to_customer", updatedAt: timestamp });
        tx.patch(orderPath, { status: nextStatus, riderStage: "GOING_TO_CUSTOMER", "stageTimes.GOING_TO_CUSTOMER": timestamp, updatedAt: timestamp });
      } else if (nextStatus === "Dropped Off") {
        if (delivery.status !== "picked_up" || (delivery.stage || delivery.status) !== "going_to_customer") throw httpError(409, "INVALID_ORDER_TRANSITION", "The rider must be On the Way before the drop-off can be recorded.");
        // This is an admin-visible arrival marker only. Delivery remains active until rider proof/completion closes locks.
        tx.patch(orderPath, { status: nextStatus, adminDropoffMarkedAt: timestamp, adminDropoffMarkedBy: uid, updatedAt: timestamp });
      }
    }

    if (tracking) tx.patch(trackingPath, { status: nextStatus, updatedAt: timestamp, [`times.${nextStatus}`]: legacyTimeLabel(timestamp) });
    else tx.create(trackingPath, { status: nextStatus, updatedAt: timestamp, times: { [nextStatus]: legacyTimeLabel(timestamp) } });
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role, action: nextStatus === "Cancelled" ? "legacy_order.cancel" : "legacy_order.status.update", targetType: "legacy_order", targetId: trackingNumber, metadata: { status: nextStatus, deliveryId: delivery?.deliveryId || null } });
    return { ok: true, trackingNumber, status: nextStatus, deliveryId: delivery?.deliveryId || null };
  });
}
