import { FirestoreRestClient } from "../firestore/client.js";
import { runTransaction } from "../firestore/transaction.js";
import { createAuditEvent } from "../audit.js";
import { normalizeRider, toLegacyPhone } from "../compat/legacy-schema.js";
import { distanceKm, planRiderCandidates } from "./candidate-planner.js";
import { sendRiderOfferPush } from "../notifications/rider-offer-push.js";

const LIVE = new Set(["offered", "accepted", "picked_up"]);
function entriesFrom(index) {
  if (index?.assignments && typeof index.assignments === "object") return { ...index.assignments };
  return index?.deliveryId ? { [index.deliveryId]: { deliveryId: index.deliveryId, riderUid: index.riderUid, status: index.status || "offered", createdAt: index.createdAt || null } } : {};
}
function validPoint(point) {
  return point && Number.isFinite(point.latitude) && point.latitude >= -90 && point.latitude <= 90 && Number.isFinite(point.longitude) && point.longitude >= -180 && point.longitude <= 180;
}
function writeIndex(tx, path, riderUid, entries, timestamp) {
  const live = Object.values(entries).filter(item => item?.deliveryId && LIVE.has(item.status));
  if (!live.length) { tx.delete(path); return; }
  const first = live[0];
  tx.set(path, { schemaVersion: 2, riderUid, assignments: entries, activeCount: live.length, deliveryId: first.deliveryId, status: first.status, createdAt: first.createdAt || timestamp, updatedAt: timestamp });
}

/**
 * Advances durable first-attempt and retry jobs. Initial jobs are created atomically
 * when a merchant order or legacy food order becomes dispatchable.
 */
export async function processNeedsCandidateJobs(env, options = {}) {
  const client = options.client || new FirestoreRestClient(env, options);
  const transact = options.runTransaction || runTransaction;
  const now = (options.now || (() => new Date()))();
  const jobs = await client.list("dispatchJobs", { filters: [{ field: "state", op: "EQUAL", value: "needs_candidate" }], pageSize: Math.min(options.pageSize || 25, 100) });
  const results = [];

  for (const jobRow of jobs) {
    const deliveryId = jobRow.deliveryId || jobRow.id;
    const deliverySnapshot = await client.get(`deliveries/${deliveryId}`);
    if (!deliverySnapshot || !["queued", "expired", "rejected"].includes(deliverySnapshot.status)) {
      results.push({ deliveryId, outcome: "stale_job" });
      continue;
    }
    const sourcePath = deliverySnapshot.source === "merchant_order" && deliverySnapshot.merchantOrderId
      ? `merchantOrders/${deliverySnapshot.merchantOrderId}`
      : deliverySnapshot.source === "legacy_order" && deliverySnapshot.trackingNumber
        ? `orders/${deliverySnapshot.trackingNumber}` : null;
    if (!sourcePath) { results.push({ deliveryId, outcome: "unsupported_source" }); continue; }
    const sourceDoc = await client.get(sourcePath);
    const branchPath = deliverySnapshot.source === "merchant_order" && sourceDoc?.branchId ? `branches/${sourceDoc.branchId}` : null;
    const branchDoc = branchPath ? await client.get(branchPath) : null;
    const pickupRecord = deliverySnapshot.source === "merchant_order" ? branchDoc : sourceDoc;
    const pickupLocation = pickupRecord?.pickupLocation;
    if (!validPoint(pickupLocation) || (deliverySnapshot.source === "merchant_order" && (!branchDoc?.active || branchDoc.merchantId !== sourceDoc.merchantId))) {
      const reason = !validPoint(pickupLocation) ? "missing_pickup_gps" : "pickup_branch_inactive_or_mismatched";
      const result = await transact(env, async tx => {
        const current = await tx.get(`dispatchJobs/${deliveryId}`);
        if (!current || current.state !== "needs_candidate") return { outcome: "job_changed" };
        tx.patch(`dispatchJobs/${deliveryId}`, { state: "waiting_admin", reason, updatedAt: now });
        return { outcome: "waiting_admin", reason };
      }, options);
      results.push({ deliveryId, ...result });
      continue;
    }
    const settings = await client.get("config/riderSystem") || {};
    if (settings.autoDispatchEnabled !== true) { results.push({ deliveryId, outcome: "auto_dispatch_disabled" }); continue; }

    // Candidate discovery is advisory. Every selected rider, capacity, lock and job state
    // is re-read in the transaction before any offer is written.
    const riderDocs = await client.list("riders", { pageSize: 100 });
    const candidates = await Promise.all(riderDocs.map(async rider => {
      const uid = rider.riderUid || rider.id;
      const [presence, active] = await Promise.all([client.get(`riderPresence/${uid}`), client.get(`riderActiveAssignments/${uid}`)]);
      const view = normalizeRider(rider, uid);
      const assignments = entriesFrom(active);
      return { rider: { riderUid: uid, status: view?.status === "active" && view?.hasLogin ? "active" : view?.status, online: view?.online, verification: { status: view?.status === "active" ? "approved" : view?.verificationStatus }, serviceAreaIds: rider.serviceAreaIds || [] }, presence, activeCount: Object.values(assignments).filter(item => item?.deliveryId && LIVE.has(item.status)).length, hasPendingOffer: Object.values(assignments).some(item => item?.status === "offered"), lastOfferedAt: rider.lastDispatchOfferedAt || null };
    }));
    const plan = planRiderCandidates({ pickupLocation, serviceAreaId: pickupRecord.serviceAreaId || deliverySnapshot.serviceAreaId || null, candidates, maxActiveOrders: settings.maxActiveOrders || 1, dispatchRadiusKm: settings.dispatchRadiusKm || 10, previousRiderUid: jobRow.previousRiderUid || deliverySnapshot.riderUid || null, now });
    if (!plan.ok || !plan.candidates.length) {
      const result = await transact(env, async tx => {
        const current = await tx.get(`dispatchJobs/${deliveryId}`);
        if (!current || current.state !== "needs_candidate") return { outcome: "job_changed" };
        tx.patch(`dispatchJobs/${deliveryId}`, { state: "waiting_admin", reason: plan.reason || "no_eligible_rider", updatedAt: now });
        return { outcome: "waiting_admin", reason: plan.reason || "no_eligible_rider" };
      }, options);
      results.push({ deliveryId, ...result });
      continue;
    }

    let assigned = false;
    for (const ranked of plan.candidates) {
      const result = await transact(env, async tx => {
        const [job, delivery, rider, presence, active, lock, config, source, branch] = await Promise.all([
          tx.get(`dispatchJobs/${deliveryId}`), tx.get(`deliveries/${deliveryId}`), tx.get(`riders/${ranked.riderUid}`),
          tx.get(`riderPresence/${ranked.riderUid}`), tx.get(`riderActiveAssignments/${ranked.riderUid}`),
          tx.get(`orderDeliveryLocks/${deliverySnapshot.orderKey}`), tx.get("config/riderSystem"), tx.get(sourcePath),
          branchPath ? tx.get(branchPath) : Promise.resolve(null)
        ]);
        if (!job || job.state !== "needs_candidate" || !delivery || !["queued", "expired", "rejected"].includes(delivery.status)) return { outcome: "job_changed" };
        const currentPickup = delivery.source === "merchant_order" ? branch : source;
        if (config?.autoDispatchEnabled !== true || !validPoint(currentPickup?.pickupLocation)) return { outcome: "dispatch_disabled_or_source_changed" };
        if (delivery.source === "merchant_order" && (!branch?.active || branch.merchantId !== source?.merchantId)) return { outcome: "pickup_branch_unavailable" };
        if (delivery.source === "legacy_order" && source.status !== "Order Received") return { outcome: "order_not_ready" };
        if (delivery.source === "merchant_order" && source.status !== "accepted") return { outcome: "order_not_ready" };
        if (lock?.deliveryId && lock.deliveryId !== deliveryId) return { outcome: "order_already_assigned" };
        const view = normalizeRider(rider, ranked.riderUid);
        const assignments = entriesFrom(active);
        const liveCount = Object.values(assignments).filter(item => item?.deliveryId && LIVE.has(item.status)).length;
        const age = Date.parse(now) - Date.parse(presence?.locationUpdatedAt);
        const serviceAreaId = currentPickup.serviceAreaId || source?.serviceAreaId || null;
        const distance = distanceKm(currentPickup.pickupLocation, presence?.location);
        const radius = Number.isFinite(config.dispatchRadiusKm) && config.dispatchRadiusKm >= 1 && config.dispatchRadiusKm <= 100 ? config.dispatchRadiusKm : 10;
        if (!view || !view.hasLogin || view.status !== "active" || !view.online || presence?.online !== true || !validPoint(presence?.location) || !Number.isFinite(age) || age < 0 || age > 120000 || distance > radius || (serviceAreaId && (!Array.isArray(rider.serviceAreaIds) || !rider.serviceAreaIds.includes(serviceAreaId))) || Object.values(assignments).some(item => item?.status === "offered") || liveCount >= (config.maxActiveOrders || 1)) return { outcome: "candidate_no_longer_eligible" };
        const expiresAt = new Date(now.getTime() + (Number.isInteger(config.offerTimeoutSeconds) && config.offerTimeoutSeconds >= 10 && config.offerTimeoutSeconds <= 120 ? config.offerTimeoutSeconds : 20) * 1000);
        const timestamp = now;
        assignments[deliveryId] = { riderUid: ranked.riderUid, deliveryId, status: "offered", createdAt: timestamp };
        tx.patch(`deliveries/${deliveryId}`, { riderUid: ranked.riderUid, status: "offered", stage: "offered", "assignment.offeredAt": timestamp, "assignment.expiresAt": expiresAt, "assignment.respondedAt": null, "assignment.rejectionReason": null, updatedAt: timestamp });
        const lockData = { schemaVersion: 1, orderKey: delivery.orderKey, source: delivery.source, deliveryId, riderUid: ranked.riderUid, status: "offered", updatedAt: timestamp };
        if (lock) tx.set(`orderDeliveryLocks/${delivery.orderKey}`, lockData); else tx.create(`orderDeliveryLocks/${delivery.orderKey}`, { ...lockData, createdAt: timestamp });
        writeIndex(tx, `riderActiveAssignments/${ranked.riderUid}`, ranked.riderUid, assignments, timestamp);
        tx.patch(`dispatchJobs/${deliveryId}`, { state: "offered", currentRiderUid: ranked.riderUid, updatedAt: timestamp, reason: "candidate_selected" });
        if (delivery.source === "legacy_order") {
          const phone = toLegacyPhone(rider.phone) || String(rider.phone || "");
          tx.patch(sourcePath, { riderId: ranked.riderUid, riderName: String(rider.name || rider.displayName || "Rider").slice(0, 120), riderPhone: phone, riderAssignedAt: timestamp, riderAssignedBy: "auto_dispatch", riderStage: "ASSIGNED", updatedAt: timestamp });
        }
        createAuditEvent(tx, { actorUid: "system:dispatch-engine", actorRole: "system", action: "delivery.auto_offer", targetType: "delivery", targetId: deliveryId, metadata: { source: delivery.source, riderUid: ranked.riderUid, attempt: Number(job.attempt || 0) + 1 } });
        return { outcome: "offered", riderUid: ranked.riderUid, expiresAt: expiresAt.toISOString() };
      }, options);
      if (result.outcome === "offered") {
        let notification = { sent: false, reason: "service_account_missing" };
        if (typeof options.sendPush === "function") {
          try { notification = await options.sendPush(env, { deliveryId, riderUid: result.riderUid }, { client, ...options }); }
          catch { notification = { sent: false, reason: "push_send_failed" }; }
        } else if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
          try { notification = await sendRiderOfferPush(env, { deliveryId, riderUid: result.riderUid }, { client, ...options }); }
          catch { notification = { sent: false, reason: "push_send_failed" }; }
        }
        try {
          await transact(env, async tx => {
            const current = await tx.get(`dispatchJobs/${deliveryId}`);
            if (current?.state === "offered" && current.currentRiderUid === result.riderUid) {
              tx.patch(`dispatchJobs/${deliveryId}`, { notification: { ...notification, attemptedAt: now }, updatedAt: now });
            }
          }, options);
        } catch { /* notification status is best-effort; the committed offer remains authoritative */ }
        results.push({ deliveryId, ...result, notification }); assigned = true; break;
      }
      if (result.outcome !== "candidate_no_longer_eligible") { results.push({ deliveryId, ...result }); break; }
    }
    if (!assigned && !results.some(item => item.deliveryId === deliveryId)) results.push({ deliveryId, outcome: "no_candidate_committed" });
  }
  return { scanned: jobs.length, processed: results.filter(item => item.outcome === "offered").length, results };
}
