/**
 * Creates the durable first-attempt dispatch records in the same transaction as
 * the order's transition into a dispatchable state. Deterministic IDs make this
 * safe to replay and prevent duplicate first-attempt jobs.
 */
export async function queueInitialDispatch(tx, target, timestamp = new Date()) {
  const deliveryId = `auto_${target.source === "merchant_order" ? target.merchantOrderId : target.trackingNumber}`;
  const deliveryPath = `deliveries/${deliveryId}`;
  const jobPath = `dispatchJobs/${deliveryId}`;
  const [existingDelivery, existingJob] = await Promise.all([tx.get(deliveryPath), tx.get(jobPath)]);

  if (existingDelivery) {
    const sameTarget = existingDelivery.source === target.source && existingDelivery.orderKey === target.orderKey &&
      (target.source === "merchant_order"
        ? existingDelivery.merchantOrderId === target.merchantOrderId
        : existingDelivery.trackingNumber === target.trackingNumber);
    if (!sameTarget) throw new Error("Initial dispatch ID is already used by another order.");
    if (!existingJob && existingDelivery.status === "queued") {
      tx.create(jobPath, { schemaVersion: 1, deliveryId, source: target.source, orderKey: target.orderKey, previousRiderUid: null, state: "needs_candidate", reason: "initial_dispatch", attempt: 0, createdAt: timestamp, updatedAt: timestamp });
    }
    return { deliveryId, created: false };
  }
  if (existingJob) throw new Error("Dispatch job exists without its initial delivery record.");

  tx.create(deliveryPath, {
    schemaVersion: 1,
    deliveryId,
    source: target.source,
    orderKey: target.orderKey,
    orderId: target.orderId,
    merchantOrderId: target.merchantOrderId || null,
    trackingNumber: target.trackingNumber || null,
    merchantId: target.merchantId || null,
    branchId: target.branchId || null,
    customerUid: target.customerUid || null,
    riderUid: null,
    status: "queued",
    stage: "queued",
    assignment: { offeredAt: null, expiresAt: null, respondedAt: null, rejectionReason: null },
    pickup: { confirmedAt: null },
    dropoff: { confirmedAt: null, proofStoragePath: null, recipientName: null },
    createdAt: timestamp,
    updatedAt: timestamp
  });
  tx.create(jobPath, {
    schemaVersion: 1,
    deliveryId,
    source: target.source,
    orderKey: target.orderKey,
    previousRiderUid: null,
    state: "needs_candidate",
    reason: "initial_dispatch",
    attempt: 0,
    createdAt: timestamp,
    updatedAt: timestamp
  });
  return { deliveryId, created: true };
}
