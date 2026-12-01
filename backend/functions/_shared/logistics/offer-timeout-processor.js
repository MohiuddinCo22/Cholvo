import { FirestoreRestClient } from "../firestore/client.js";
import { runTransaction } from "../firestore/transaction.js";

const LIVE_ASSIGNMENT_STATUSES = new Set(["offered", "accepted", "picked_up"]);

function entriesFrom(index) {
  if (index?.assignments && typeof index.assignments === "object") return { ...index.assignments };
  return index?.deliveryId ? { [index.deliveryId]: { deliveryId: index.deliveryId, riderUid: index.riderUid, status: index.status || "offered", createdAt: index.createdAt || null } } : {};
}

function expiryMillis(delivery) {
  const raw = delivery?.assignment?.expiresAt;
  if (!raw) return NaN;
  if (typeof raw?.toDate === "function") return raw.toDate().getTime();
  return new Date(raw).getTime();
}

/**
 * Sweeps due offers and atomically closes their assignment locks. This is a watchdog,
 * not a 20-second precision timer: Cloudflare Cron's practical minimum cadence is
 * one minute. The durable dispatch job is left in `needs_candidate` for the next
 * dispatch-engine increment to claim and advance.
 */
export async function processDueOfferTimeouts(env, options = {}) {
  const client = options.client || new FirestoreRestClient(env, options);
  const transact = options.runTransaction || runTransaction;
  const clock = options.now || (() => new Date());
  const rows = await client.list("deliveries", { filters: [{ field: "status", op: "EQUAL", value: "offered" }], pageSize: 100 });
  const now = clock();
  const due = rows.filter(row => expiryMillis(row) <= now.getTime());
  const results = [];

  for (const candidate of due) {
    const result = await transact(env, async tx => {
      const delivery = await tx.get(`deliveries/${candidate.deliveryId}`);
      if (!delivery || delivery.status !== "offered" || expiryMillis(delivery) > now.getTime()) return { outcome: "skipped", deliveryId: candidate.deliveryId };

      const riderUid = delivery.riderUid;
      const lockPath = `orderDeliveryLocks/${delivery.orderKey}`;
      const lock = await tx.get(lockPath);
      const assignmentPath = riderUid ? `riderActiveAssignments/${riderUid}` : null;
      const assignmentIndex = assignmentPath ? await tx.get(assignmentPath) : null;
      const entries = entriesFrom(assignmentIndex);
      const jobPath = `dispatchJobs/${delivery.deliveryId}`;
      const existingJob = await tx.get(jobPath);
      const timestamp = now;

      tx.patch(`deliveries/${delivery.deliveryId}`, {
        status: "expired",
        stage: "expired",
        "assignment.respondedAt": timestamp,
        "assignment.expiredAt": timestamp,
        "assignment.expiryReason": "offer_timeout",
        updatedAt: timestamp
      });
      if (lock?.deliveryId === delivery.deliveryId) tx.delete(lockPath);

      if (assignmentPath && entries[delivery.deliveryId]) {
        delete entries[delivery.deliveryId];
        const live = Object.values(entries).filter(item => item?.deliveryId);
        if (!live.length) tx.delete(assignmentPath);
        else {
          const first = live[0];
          tx.set(assignmentPath, {
            schemaVersion: 2,
            riderUid,
            assignments: entries,
            activeCount: live.length,
            deliveryId: first.deliveryId,
            status: first.status,
            createdAt: first.createdAt || timestamp,
            updatedAt: timestamp
          });
        }
      }

      const job = {
        schemaVersion: 1,
        deliveryId: delivery.deliveryId,
        source: delivery.source || null,
        orderKey: delivery.orderKey || null,
        previousRiderUid: riderUid || null,
        state: "needs_candidate",
        reason: "offer_timeout",
        attempt: Number(existingJob?.attempt || 0) + 1,
        createdAt: existingJob?.createdAt || timestamp,
        updatedAt: timestamp
      };
      if (existingJob) tx.set(jobPath, job); else tx.create(jobPath, job);
      return { outcome: "expired", deliveryId: delivery.deliveryId, jobState: job.state };
    }, options);
    results.push(result);
  }

  return { scanned: rows.length, due: due.length, processed: results.filter(x => x.outcome === "expired").length, results };
}
