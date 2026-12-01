// Phase 12 — admin Rider state changes (server-authoritative).
//
// KYC approve / reject is NOT here: it stays in logistics/service.js `reviewRiderKyc()` behind
// POST /api/admin/riders/{riderUid}/verification (single source of truth, includes riderCode allocation).
//
// Vocabulary (see PHASE12-AUDIT.md):
//   approvalStatus / canonical `status`  KYC + sanction state (APPROVED/active, PENDING, REJECTED, BLOCKED/suspended)
//   `active`                             reversible operational pause set by an admin; NEVER grants eligibility
//   `archived`                           soft delete: record, history and KYC evidence kept, rider ineligible
// Both schemas are supported: legacy riders (no `status`, approvalStatus/active/isOnline) and canonical riders (`status`).
// Every action is idempotent: repeating it returns the current state with changed:false and writes nothing.
import { runTransaction } from "../firestore/transaction.js";
import { FirestoreRestClient } from "../firestore/client.js";
import { createAuditEvent } from "../audit.js";
import { httpError, requireObject, requireString } from "../phase7/validation.js";
import { legacyRiderMirror, normalizeRider } from "../compat/legacy-schema.js";

export const RIDER_ACTIONS = Object.freeze(["block", "unblock", "activate", "deactivate", "reopen_review", "archive", "restore"]);
const ADMIN_ROLES = new Set(["admin", "super_admin"]);
const LIVE_DELIVERY = ["offered", "accepted", "picked_up"];
const LIVE_LEGACY_ORDER = ["Order Received", "Picked Up", "On the Way", "Dropped Off"];
const VERIFIED_STATES = ["approved", "legacy_approved"];

function requireAdmin(user) {
  if (!user || typeof user.uid !== "string" || !user.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  if (!ADMIN_ROLES.has(user.role)) throw httpError(403, "ADMIN_ONLY", "Admin permission is required.");
}
const riderId = value => requireString(value, "riderUid", { min: 8, max: 128, pattern: /^[A-Za-z0-9_-]+$/ });
const isBlockedDoc = doc => (typeof doc.status === "string" ? doc.status === "suspended" || doc.approvalStatus === "BLOCKED" : doc.approvalStatus === "BLOCKED");

/** Legacy orders assigned through the old admin panel have no `deliveries` record, so they are found by orders.riderId. */
async function liveLegacyOrders(env, riderUid, options) {
  const client = options.client || new FirestoreRestClient(env, options);
  const rows = await client.list("orders", { filters: [{ field: "riderId", op: "EQUAL", value: riderUid }] });
  return rows.filter(o => o.riderId === riderUid && LIVE_LEGACY_ORDER.includes(o.status) && o.riderStage !== "REJECTED").map(o => o.tn || o.id).filter(Boolean).slice(0, 20);
}

export async function setRiderAdminState(env, user, riderUidInput, body, options = {}) {
  requireAdmin(user);
  const riderUid = riderId(riderUidInput);
  requireObject(body);
  for (const key of Object.keys(body)) if (key !== "action") throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be supplied.`);
  const action = requireString(body.action, "action", { max: 32 });
  if (!RIDER_ACTIONS.includes(action)) throw httpError(400, "INVALID_RIDER_ACTION", `action must be one of: ${RIDER_ACTIONS.join(", ")}.`);
  // Archive refuses while a legacy order is still assigned to the rider (checked before the transaction; see limitations).
  const legacyOrders = action === "archive" ? await liveLegacyOrders(env, riderUid, options) : [];
  const run = options.runTransaction || runTransaction;

  return run(env, async tx => {
    const path = `riders/${riderUid}`;
    const rider = await tx.get(path);
    if (!rider) throw httpError(404, "RIDER_NOT_FOUND", "Rider was not found.");
    const view = normalizeRider(rider, riderUid);
    const canonical = view.source === "canonical", hasLogin = view.hasLogin;
    const archived = rider.archived === true, blocked = isBlockedDoc(rider), paused = rider.active === false;
    const timestamp = new Date();
    const source = canonical ? "canonical" : "legacy";
    const respond = (changed, doc, extra = {}) => ({ ok: true, riderUid, action, changed, status: normalizeRider(doc, riderUid).status, blocked: isBlockedDoc(doc), active: doc.active !== false, archived: doc.archived === true, ...extra });
    const needLogin = () => { if (!hasLogin) throw httpError(409, "RIDER_NO_LOGIN", "This rider has no app login. Use Deactivate / Activate or Archive."); };

    // ---- reads that every state-reducing action needs (all reads happen before any write)
    const reduces = ["block", "deactivate", "reopen_review", "archive"].includes(action);
    const presence = hasLogin && reduces ? await tx.get(`riderPresence/${riderUid}`) : null;
    let activeDelivery = null; let activeDeliveries = [];
    if (hasLogin && (reduces || action === "block")) {
      const assignment = await tx.get(`riderActiveAssignments/${riderUid}`);
      const entries = assignment?.assignments && typeof assignment.assignments === "object"
        ? Object.values(assignment.assignments)
        : (assignment?.deliveryId ? [{ deliveryId: assignment.deliveryId, status: assignment.status }] : []);
      for (const entry of entries) {
        if (!entry?.deliveryId) continue;
        const delivery = await tx.get(`deliveries/${entry.deliveryId}`);
        const expired = delivery?.status === "offered" && !(Date.parse(delivery.assignment?.expiresAt) > timestamp.getTime());
        if (delivery && LIVE_DELIVERY.includes(delivery.status) && !expired) activeDeliveries.push({ deliveryId: entry.deliveryId, status: delivery.status });
      }
      activeDelivery = activeDeliveries[0] || null; // keep the Phase 12 response field for older Admin clients
    }
    const presenceOffline = () => { if (presence) tx.update(`riderPresence/${riderUid}`, { online: false, location: null, locationUpdatedAt: null, updatedAt: timestamp, expiresAt: new Date(timestamp.getTime() + 10 * 60 * 1000) }); };
    const commit = (patch, extra = {}, meta = {}) => {
      tx.patch(path, { ...patch, updatedAt: timestamp });
      createAuditEvent(tx, { actorUid: user.uid, actorRole: user.role, action: `rider.${action}`, targetType: "rider", targetId: riderUid, metadata: { source, hasLogin, ...meta } });
      return respond(true, { ...rider, ...patch }, extra);
    };

    switch (action) {
      case "block": {
        needLogin();
        if (archived || blocked) return respond(false, rider);
        presenceOffline();
        const patch = { approvalStatus: "BLOCKED", isOnline: false, blockedAt: timestamp, blockedBy: user.uid, blockedFrom: { status: canonical ? rider.status : null, approvalStatus: rider.approvalStatus ?? null } };
        if (canonical) { patch.status = "suspended"; patch.online = false; }
        // The rider's live delivery (if any) is reported, never silently cancelled; see report: rider delivery actions do not re-check status.
        return commit(patch, { activeDelivery, activeDeliveries }, { activeDeliveryId: activeDelivery?.deliveryId ?? null, activeDeliveryCount: activeDeliveries.length });
      }
      case "unblock": {
        needLogin();
        if (archived) throw httpError(409, "RIDER_ARCHIVED", "Restore this rider from the archive first.");
        if (!blocked) return respond(false, rider);
        const nid = canonical ? null : await tx.get(`riders/${riderUid}/docs/nidFront`);
        // Reactivation never bypasses KYC: back to ACTIVE only when approval is demonstrable, otherwise back to review.
        const verified = canonical ? VERIFIED_STATES.includes(rider.verification?.status)
          : (rider.privacyAccepted === true && Boolean(rider.photo) && Boolean(rider.approvedAt) && Boolean(nid?.data));
        const wasRejected = rider.blockedFrom?.status === "rejected" || rider.blockedFrom?.approvalStatus === "REJECTED" || rider.verification?.status === "rejected";
        const target = verified ? "active" : wasRejected ? "rejected" : (canonical && rider.verification?.status === "submitted" ? "verification_submitted" : "pending_verification");
        const patch = { approvalStatus: legacyRiderMirror({ status: target, online: false }).approvalStatus, isOnline: false, unblockedAt: timestamp, unblockedBy: user.uid };
        if (canonical) { patch.status = target; patch.online = false; }
        return commit(patch, { requiresKycReview: target !== "active" }, { target });
      }
      case "deactivate": {
        if (paused) return respond(false, rider);
        presenceOffline();
        const patch = { active: false, deactivatedAt: timestamp, deactivatedBy: user.uid };
        if (hasLogin) { patch.isOnline = false; if (canonical) patch.online = false; }
        return commit(patch, { activeDelivery, activeDeliveries }, { activeDeliveryId: activeDelivery?.deliveryId ?? null, activeDeliveryCount: activeDeliveries.length });
      }
      case "activate": {
        if (archived) throw httpError(409, "RIDER_ARCHIVED", "Restore this rider from the archive first.");
        if (!paused) return respond(false, rider);
        if (hasLogin) {
          if (blocked) throw httpError(409, "RIDER_BLOCKED", "This rider is blocked. Unblock the rider first.");
          const approved = canonical ? rider.status === "active" : rider.approvalStatus === "APPROVED";
          if (!approved) throw httpError(409, "RIDER_NOT_APPROVED", "Activation only re-enables an approved rider. Approve the rider's KYC first.");
        }
        return commit({ active: true, reactivatedAt: timestamp, reactivatedBy: user.uid });
      }
      case "reopen_review": {
        needLogin();
        if (archived) throw httpError(409, "RIDER_ARCHIVED", "Restore this rider from the archive first.");
        if (blocked) throw httpError(409, "RIDER_BLOCKED", "This rider is blocked. Unblock the rider first.");
        const pendingNow = canonical ? ["pending_verification", "verification_submitted"].includes(rider.status) : (rider.approvalStatus || "PENDING") === "PENDING";
        if (pendingNow) return respond(false, rider);
        const nid = await tx.get(`riders/${riderUid}/docs/nidFront`);
        presenceOffline();
        const patch = { approvalStatus: "PENDING", isOnline: false, reviewReopenedAt: timestamp, reviewReopenedBy: user.uid };
        if (canonical) {
          // Only mark KYC "submitted" when evidence really exists, so the review endpoint can approve it later; otherwise the rider must resubmit.
          const evidence = (Array.isArray(rider.verification?.documents) && rider.verification.documents.length > 0) || (Boolean(rider.photo) && Boolean(nid?.data));
          Object.assign(patch, { status: evidence ? "verification_submitted" : "pending_verification", online: false, "verification.status": evidence ? "submitted" : "not_submitted", "verification.reviewedAt": null, "verification.reviewedBy": null, "verification.rejectionReason": null });
        }
        return commit(patch, { activeDelivery, activeDeliveries }, { activeDeliveryId: activeDelivery?.deliveryId ?? null, activeDeliveryCount: activeDeliveries.length });
      }
      case "archive": {
        if (archived) return respond(false, rider);
        if (activeDeliveries.length || legacyOrders.length) throw httpError(409, "RIDER_HAS_ACTIVE_DELIVERY", "This rider still has an active delivery. Reassign or finish it before archiving.");
        presenceOffline();
        const patch = { archived: true, archivedAt: timestamp, archivedBy: user.uid, archivedFrom: { status: canonical ? rider.status : null, approvalStatus: rider.approvalStatus ?? null, active: rider.active !== false }, active: false };
        if (hasLogin) { patch.approvalStatus = "BLOCKED"; patch.isOnline = false; if (canonical) { patch.status = "suspended"; patch.online = false; } }
        return commit(patch);
      }
      case "restore": {
        if (!archived) return respond(false, rider);
        // Restoring only brings the record back into the list. The rider stays blocked/inactive until an admin unblocks/activates explicitly.
        return commit({ archived: false, restoredAt: timestamp, restoredBy: user.uid });
      }
      default: throw httpError(400, "INVALID_RIDER_ACTION", "Unsupported action.");
    }
  }, options);
}
