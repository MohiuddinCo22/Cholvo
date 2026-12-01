import { runTransaction } from "../firestore/transaction.js";
import { createAuditEvent } from "../audit.js";
import { httpError } from "../phase7/validation.js";
import { isLegacyTn } from "../compat/legacy-schema.js";

const isAdmin = user => ["admin", "super_admin"].includes(user?.role);
export async function unassignLegacyRider(env, user, trackingNumber, options = {}) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  if (!isAdmin(user)) throw httpError(403, "ADMIN_ONLY", "Admin access is required.");
  if (!isLegacyTn(trackingNumber)) throw httpError(400, "INVALID_TRACKING_NUMBER", "A valid tracking number is required.");
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const orderPath = `orders/${trackingNumber}`;
    const order = await tx.get(orderPath);
    if (!order) throw httpError(404, "ORDER_NOT_FOUND", "Order was not found.");
    if (["Delivered", "Cancelled", "Returned"].includes(order.status)) throw httpError(409, "ORDER_TERMINAL", "A completed or cancelled order cannot be unassigned.");
    const orderKey = `legacy_${trackingNumber}`;
    const lockPath = `orderDeliveryLocks/${orderKey}`;
    const lock = await tx.get(lockPath);
    if (!lock?.deliveryId) {
      if (order.riderId) throw httpError(409, "DELIVERY_NOT_MANAGED", "This legacy rider assignment has no managed delivery record. Reconcile it before removing the rider.");
      return { ok: true, trackingNumber, unchanged: true };
    }
    const deliveryId = lock.deliveryId;
    const delivery = await tx.get(`deliveries/${deliveryId}`);
    if (!delivery || delivery.riderUid == null || delivery.status !== "offered") {
      throw httpError(409, "DELIVERY_ALREADY_ACCEPTED", "The rider has accepted or started this delivery. Reassign through the Admin dispatch workflow instead.");
    }
    const riderUid = delivery.riderUid;
    const riderPath = `riderActiveAssignments/${riderUid}`;
    const riderIndex = await tx.get(riderPath);
    const assignments = riderIndex?.assignments && typeof riderIndex.assignments === "object" ? { ...riderIndex.assignments } : riderIndex?.deliveryId ? { [riderIndex.deliveryId]: { deliveryId: riderIndex.deliveryId, riderUid, status: riderIndex.status || "offered", createdAt: riderIndex.createdAt || null } } : {};
    delete assignments[deliveryId];
    const remaining = Object.values(assignments).filter(item => item?.deliveryId && ["offered", "accepted", "picked_up"].includes(item.status));
    const timestamp = new Date();
    tx.update(`deliveries/${deliveryId}`, { status: "cancelled", stage: "cancelled", cancelReason: "admin_unassigned", updatedAt: timestamp });
    tx.delete(lockPath);
    if (!remaining.length) tx.delete(riderPath);
    else {
      const first = remaining[0];
      tx.set(riderPath, { schemaVersion: 2, riderUid, assignments, activeCount: remaining.length, deliveryId: first.deliveryId, status: first.status, createdAt: first.createdAt || timestamp, updatedAt: timestamp });
    }
    const job = await tx.get(`dispatchJobs/${deliveryId}`);
    if (job) tx.patch(`dispatchJobs/${deliveryId}`, { state: "waiting_admin", reason: "admin_unassigned", previousRiderUid: riderUid, currentRiderUid: null, updatedAt: timestamp });
    tx.patch(orderPath, { riderId: null, riderName: null, riderPhone: null, riderAssignedAt: null, riderAssignedBy: null, riderStage: null, updatedAt: timestamp });
    createAuditEvent(tx, { actorUid: user.uid, actorRole: user.role, action: "delivery.admin_unassigned", targetType: "delivery", targetId: deliveryId, metadata: { trackingNumber, riderUid } });
    return { ok: true, trackingNumber, deliveryId, riderUid, status: "unassigned" };
  }, options);
}
