import test from "node:test";
import assert from "node:assert/strict";
import { distanceKm, planRiderCandidates } from "../functions/_shared/logistics/candidate-planner.js";

const now = new Date("2026-11-28T06:00:00.000Z");
const pickupLocation = { latitude: 22.3569, longitude: 91.7832 };
const candidate = (uid, overrides = {}) => ({
  rider: { riderUid: uid, status: "active", online: true, verification: { status: "approved" }, serviceAreaIds: ["ctg-central"] },
  presence: { online: true, location: { latitude: 22.357, longitude: 91.784 }, locationUpdatedAt: new Date(now.getTime() - 20_000) },
  activeCount: 0, hasPendingOffer: false, lastOfferedAt: new Date(now.getTime() - 60_000), ...overrides
});

test("candidate planner fails closed when pickup GPS is absent", () => {
  const result = planRiderCandidates({ candidates: [candidate("r1")], now });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "missing_or_invalid_pickup_location");
  assert.deepEqual(result.candidates, []);
});

test("candidate planner excludes unapproved, stale, busy and pending-offer riders", () => {
  const stale = candidate("stale"); stale.presence.locationUpdatedAt = new Date(now.getTime() - 121_000);
  const busy = candidate("busy", { activeCount: 2 });
  const pending = candidate("pending", { hasPendingOffer: true });
  const unapproved = candidate("unapproved"); unapproved.rider.status = "pending_verification";
  const result = planRiderCandidates({ pickupLocation, candidates: [stale, busy, pending, unapproved], maxActiveOrders: 2, now });
  assert.equal(result.candidates.length, 0);
  assert.deepEqual(result.excluded.map(x => x.reason).sort(), ["active_capacity_reached_or_unknown", "pending_offer_exists", "rider_not_approved_and_online", "stale_or_missing_gps"].sort());
});

test("candidate planner enforces service area and radius, then ranks distance and workload", () => {
  const near = candidate("near", { activeCount: 1 });
  const farther = candidate("far", { activeCount: 0 }); farther.presence.location = { latitude: 22.36, longitude: 91.79 };
  const wrongArea = candidate("wrong-area"); wrongArea.rider.serviceAreaIds = ["ctg-north"];
  const result = planRiderCandidates({ pickupLocation, serviceAreaId: "ctg-central", candidates: [farther, near, wrongArea], maxActiveOrders: 2, dispatchRadiusKm: 10, now });
  assert.deepEqual(result.candidates.map(x => x.riderUid), ["near", "far"]);
  assert.equal(result.excluded[0].reason, "service_area_mismatch");
});

test("candidate planner never offers again to the previous rider in the same retry cycle", () => {
  const result = planRiderCandidates({ pickupLocation, candidates: [candidate("r1"), candidate("r2")], previousRiderUid: "r1", now });
  assert.deepEqual(result.candidates.map(x => x.riderUid), ["r2"]);
  assert.equal(result.excluded[0].reason, "previous_rider_in_current_cycle");
});

test("Haversine distance is zero for identical coordinates", () => {
  assert.equal(distanceKm(pickupLocation, pickupLocation), 0);
});
