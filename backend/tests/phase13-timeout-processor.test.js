import test from "node:test";
import assert from "node:assert/strict";
import { processDueOfferTimeouts } from "../functions/_shared/logistics/offer-timeout-processor.js";
import { FakeFirestore, opts } from "./helpers/fake-firestore.js";

const fixedNow = new Date("2026-11-28T06:01:00.000Z");

test("Phase 13C: due offer expires, releases both locks and creates durable reassignment job", async () => {
  const db = new FakeFirestore();
  db.seed("deliveries/d1", { deliveryId: "d1", riderUid: "r1", orderKey: "parcel:p1", source: "parcel", status: "offered", stage: "offered", assignment: { expiresAt: "2026-11-28T06:00:20.000Z" } });
  db.seed("orderDeliveryLocks/parcel:p1", { deliveryId: "d1", riderUid: "r1" });
  db.seed("riderActiveAssignments/r1", { schemaVersion: 2, riderUid: "r1", assignments: { d1: { deliveryId: "d1", status: "offered" }, d2: { deliveryId: "d2", status: "accepted" } }, activeCount: 2, deliveryId: "d1", status: "offered" });
  const result = await processDueOfferTimeouts({}, { ...opts(db), now: () => fixedNow });
  assert.equal(result.processed, 1);
  assert.equal(db.plain("deliveries/d1").status, "expired");
  assert.equal(db.exists("orderDeliveryLocks/parcel:p1"), false);
  assert.equal(db.plain("riderActiveAssignments/r1").activeCount, 1);
  assert.equal(db.plain("riderActiveAssignments/r1").assignments.d2.status, "accepted");
  assert.equal(db.plain("dispatchJobs/d1").state, "needs_candidate");
  assert.equal(db.plain("dispatchJobs/d1").reason, "offer_timeout");
});

test("Phase 13C: future offers are not modified", async () => {
  const db = new FakeFirestore();
  db.seed("deliveries/d2", { deliveryId: "d2", riderUid: "r1", orderKey: "parcel:p2", status: "offered", assignment: { expiresAt: "2026-11-28T06:02:00.000Z" } });
  const result = await processDueOfferTimeouts({}, { ...opts(db), now: () => fixedNow });
  assert.equal(result.due, 0);
  assert.equal(db.plain("deliveries/d2").status, "offered");
});

test("Phase 13C: repeated sweeps do not expire or enqueue the same offer twice", async () => {
  const db = new FakeFirestore();
  db.seed("deliveries/d3", { deliveryId: "d3", riderUid: "r3", orderKey: "parcel:p3", status: "offered", assignment: { expiresAt: "2026-11-28T06:00:10.000Z" } });
  db.seed("orderDeliveryLocks/parcel:p3", { deliveryId: "d3", riderUid: "r3" });
  await processDueOfferTimeouts({}, { ...opts(db), now: () => fixedNow });
  const again = await processDueOfferTimeouts({}, { ...opts(db), now: () => fixedNow });
  assert.equal(again.processed, 0);
  assert.equal(db.plain("dispatchJobs/d3").attempt, 1);
});
