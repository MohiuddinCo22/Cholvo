import test from "node:test";
import assert from "node:assert/strict";
import { parsePickupLocationInput, resolveDispatchPickup } from "../functions/_shared/logistics/pickup-location.js";

const gps = { latitude: 22.3569, longitude: 91.7832 };

test("merchant dispatch pickup resolves only from explicit branch canonical GPS", () => {
  const branch = { branchId: "branch123", address: "GEC, Chattogram", pickupLocation: gps, serviceAreaId: "ctg-central" };
  assert.deepEqual(resolveDispatchPickup({ source: "merchant_order", branch }), {
    ok: true, source: "merchant_branch", sourceId: "branch123", pickupLocation: gps, serviceAreaId: "ctg-central"
  });
});

test("legacy parcel and food pickup resolve only from explicit canonical GPS", () => {
  const legacyOrder = { tn: "CHV-123456", pickup: "GEC, Chattogram", pickupLocation: gps, serviceAreaId: "ctg-central" };
  assert.equal(resolveDispatchPickup({ source: "legacy_order", legacyOrder }).ok, true);
});

test("address-only legacy and merchant records fail closed", () => {
  assert.equal(resolveDispatchPickup({ source: "legacy_order", legacyOrder: { pickup: "GEC, Chattogram" } }).reason, "missing_or_invalid_pickup_location");
  assert.equal(resolveDispatchPickup({ source: "merchant_order", branch: { address: "GEC, Chattogram" } }).reason, "missing_or_invalid_pickup_location");
});

test("unsupported source and invalid coordinates are rejected", () => {
  assert.equal(resolveDispatchPickup({ source: "unknown" }).reason, "unsupported_order_source");
  assert.throws(() => parsePickupLocationInput({ latitude: 100, longitude: 91 }), { code: "INVALID_PICKUP_LOCATION" });
  assert.deepEqual(parsePickupLocationInput(gps), gps);
});
