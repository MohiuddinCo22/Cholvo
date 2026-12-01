import { runTransaction } from "../firestore/transaction.js";
import { createAuditEvent } from "../audit.js";
import { requireDocumentId, httpError } from "../phase7/validation.js";

const isAdmin = user => ["admin", "super_admin"].includes(user?.role);
const validPoint = point => point && Number.isFinite(point.latitude) && point.latitude >= -90 && point.latitude <= 90 && Number.isFinite(point.longitude) && point.longitude >= -180 && point.longitude <= 180;
export async function retryDispatchJob(env, user, deliveryId, options = {}) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  if (!isAdmin(user)) throw httpError(403, "ADMIN_ONLY", "Admin access is required.");
  requireDocumentId(deliveryId, "deliveryId");
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const [job, delivery] = await Promise.all([tx.get(`dispatchJobs/${deliveryId}`), tx.get(`deliveries/${deliveryId}`)]);
    if (!job || !delivery) throw httpError(404, "DISPATCH_JOB_NOT_FOUND", "Dispatch job was not found.");
    if (job.state !== "waiting_admin") throw httpError(409, "DISPATCH_JOB_NOT_WAITING", "Only a job in the Admin waiting queue can be retried.");
    if (!["queued", "expired", "rejected"].includes(delivery.status)) throw httpError(409, "DELIVERY_NOT_RETRYABLE", "This delivery is no longer eligible for retry.");
    let source, branch = null;
    if (delivery.source === "legacy_order" && delivery.trackingNumber) {
      source = await tx.get(`orders/${delivery.trackingNumber}`);
      if (!source || source.status !== "Order Received") throw httpError(409, "ORDER_NOT_READY", "The legacy order is no longer waiting for dispatch.");
      if (!validPoint(source.pickupLocation)) throw httpError(409, "PICKUP_GPS_REQUIRED", "Add valid pickup GPS before retrying this dispatch job.");
    } else if (delivery.source === "merchant_order" && delivery.merchantOrderId) {
      source = await tx.get(`merchantOrders/${delivery.merchantOrderId}`);
      if (!source || source.status !== "accepted") throw httpError(409, "ORDER_NOT_READY", "The merchant order is no longer accepted and ready for dispatch.");
      branch = source.branchId ? await tx.get(`branches/${source.branchId}`) : null;
      if (!branch?.active || branch.merchantId !== source.merchantId) throw httpError(409, "PICKUP_BRANCH_UNAVAILABLE", "The pickup branch is inactive or unavailable.");
      if (!validPoint(branch.pickupLocation)) throw httpError(409, "PICKUP_GPS_REQUIRED", "Add valid pickup GPS before retrying this dispatch job.");
    } else throw httpError(409, "UNSUPPORTED_DISPATCH_SOURCE", "This dispatch source cannot be retried automatically.");
    const lock = delivery.orderKey ? await tx.get(`orderDeliveryLocks/${delivery.orderKey}`) : null;
    if (lock?.deliveryId && lock.deliveryId !== deliveryId && !["cancelled", "delivered", "expired", "rejected"].includes(lock.status)) {
      throw httpError(409, "ORDER_ALREADY_ASSIGNED", "Another delivery currently holds this order.");
    }
    const timestamp = new Date();
    tx.update(`dispatchJobs/${deliveryId}`, { state: "needs_candidate", reason: "admin_retry", retryRequestedBy: user.uid, retryRequestedAt: timestamp, updatedAt: timestamp });
    createAuditEvent(tx, { actorUid: user.uid, actorRole: user.role, action: "dispatch.retry.requested", targetType: "delivery", targetId: deliveryId, metadata: { source: delivery.source, attempt: Number(job.attempt) || 0 } });
    return { ok: true, deliveryId, state: "needs_candidate" };
  }, options);
}
