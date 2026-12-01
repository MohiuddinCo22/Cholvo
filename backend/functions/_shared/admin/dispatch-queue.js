// Phase 13M — bounded, admin-only view of durable dispatch jobs.
import { FirestoreRestClient } from "../firestore/client.js";
import { httpError } from "../phase7/validation.js";

const isAdmin = user => ["admin", "super_admin"].includes(user?.role);
function requireAdmin(user) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  if (!isAdmin(user)) throw httpError(403, "ADMIN_ONLY", "Admin access is required.");
}

export async function getDispatchQueue(env, user, options = {}) {
  requireAdmin(user);
  const client = options.client || (options.listCollection && options.getDocument ? null : new FirestoreRestClient(env, options));
  const list = options.listCollection || ((path, query) => client.list(path, query));
  const get = options.getDocument || (path => client.get(path));
  const [waiting, queued] = await Promise.all([
    list("dispatchJobs", { filters: [{ field: "state", op: "EQUAL", value: "waiting_admin" }], pageSize: 100 }),
    list("dispatchJobs", { filters: [{ field: "state", op: "EQUAL", value: "needs_candidate" }], pageSize: 100 })
  ]);
  const unique = new Map();
  for (const row of [...waiting, ...queued]) {
    const deliveryId = row.deliveryId || row.id;
    if (deliveryId) unique.set(deliveryId, row);
  }
  const items = await Promise.all([...unique.values()].map(async job => {
    const deliveryId = job.deliveryId || job.id;
    const delivery = await get(`deliveries/${deliveryId}`);
    if (!delivery || ["cancelled", "delivered"].includes(delivery.status)) return null;
    let order = null;
    if (delivery.source === "legacy_order" && delivery.trackingNumber) {
      const raw = await get(`orders/${delivery.trackingNumber}`);
      if (raw) order = {
        reference: delivery.trackingNumber,
        type: raw.type || raw.legacyType || "legacy",
        pickup: raw.pickup || raw.from || "",
        dropoff: raw.drop || raw.addr || raw.address || "",
        customerName: raw.customerName || raw.name || ""
      };
    } else if (delivery.source === "merchant_order" && delivery.orderId) {
      const [canonical, merchantOrder] = await Promise.all([
        get(`orders/${delivery.orderId}`),
        delivery.merchantOrderId ? get(`merchantOrders/${delivery.merchantOrderId}`) : null
      ]);
      const branch = merchantOrder?.branchId ? await get(`branches/${merchantOrder.branchId}`) : null;
      const address = canonical?.deliveryAddress || {};
      order = {
        reference: delivery.orderId,
        type: canonical?.orderType || "merchant",
        pickup: typeof branch?.address === "string" ? branch.address : branch?.address?.addressLine || branch?.address?.formattedAddress || "",
        dropoff: address.addressLine || "",
        customerName: address.recipientName || ""
      };
    }
    return {
      deliveryId,
      merchantOrderId: delivery.merchantOrderId || null,
      trackingNumber: delivery.trackingNumber || null,
      source: delivery.source || job.source || "unknown",
      status: delivery.status || "unknown",
      state: job.state,
      reason: job.reason || null,
      attempt: Number(job.attempt) || 0,
      previousRiderUid: job.previousRiderUid || null,
      currentRiderUid: delivery.riderUid || job.currentRiderUid || null,
      createdAt: job.createdAt || delivery.createdAt || null,
      updatedAt: job.updatedAt || delivery.updatedAt || null,
      order
    };
  }));
  const result = items.filter(Boolean).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))).slice(0, 100);
  return { ok: true, items: result, count: result.length };
}
