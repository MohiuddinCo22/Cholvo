import test from "node:test";
import assert from "node:assert/strict";
import { updateAdminPickupLocation } from "../functions/_shared/admin/pickup-location.js";

const admin = { uid: "admin-user-123", role: "admin" };
const gps = { latitude: 22.3569, longitude: 91.7832 };
function harness(records = {}) {
  const writes = [];
  const reads = [];
  const runTransaction = async (_env, callback) => callback({
    get: async path => { reads.push(path); return records[path] ?? null; },
    patch: (path, value) => writes.push({ type: "patch", path, value }),
    create: (path, value) => writes.push({ type: "create", path, value })
  });
  return { writes, reads, runTransaction };
}

test("admin can save canonical GPS and an active configured service area for a legacy order", async () => {
  const h = harness({ "orders/CHV-123456": { tn: "CHV-123456", status: "Order Received" }, "serviceZones/ctg-central": { active: true } });
  const result = await updateAdminPickupLocation({}, admin, { targetType: "legacy_order", targetId: "CHV-123456", pickupLocation: gps, serviceAreaId: "ctg-central" }, h);
  assert.equal(result.ok, true);
  assert.deepEqual(h.writes[0].value.pickupLocation, gps);
  assert.equal(h.writes[0].value.serviceAreaId, "ctg-central");
  assert.equal(h.writes[1].value.action, "dispatch.pickup_location.update");
});

test("admin can save branch pickup GPS without a service area", async () => {
  const h = harness({ "branches/branch_123": { branchId: "branch_123", active: true } });
  const result = await updateAdminPickupLocation({}, admin, { targetType: "merchant_branch", targetId: "branch_123", pickupLocation: gps }, h);
  assert.equal(result.ok, true);
  assert.equal(h.writes[0].path, "branches/branch_123");
  assert.equal(h.writes[0].value.serviceAreaId, null);
});

test("non-admin users cannot change pickup GPS", async () => {
  await assert.rejects(() => updateAdminPickupLocation({}, { uid: "merchant-123", role: "merchant" }, { targetType: "legacy_order", targetId: "CHV-123456", pickupLocation: gps }), { code: "ADMIN_ONLY" });
});

test("invalid GPS and unknown service area are rejected without writes", async () => {
  const h = harness({ "orders/CHV-123456": { tn: "CHV-123456", status: "Order Received" } });
  await assert.rejects(() => updateAdminPickupLocation({}, admin, { targetType: "legacy_order", targetId: "CHV-123456", pickupLocation: { latitude: 200, longitude: 300 } }, h), { code: "INVALID_PICKUP_LOCATION" });
  await assert.rejects(() => updateAdminPickupLocation({}, admin, { targetType: "legacy_order", targetId: "CHV-123456", pickupLocation: gps, serviceAreaId: "missing-zone" }, h), { code: "SERVICE_AREA_NOT_FOUND" });
  assert.equal(h.writes.length, 0);
});

test("legacy pickup GPS cannot be changed after assignment or terminal status", async () => {
  const assigned = harness({ "orders/CHV-123456": { riderId: "rider-123" } });
  await assert.rejects(() => updateAdminPickupLocation({}, admin, { targetType: "legacy_order", targetId: "CHV-123456", pickupLocation: gps }, assigned), { code: "ORDER_ALREADY_ASSIGNED" });
  const terminal = harness({ "orders/CHV-123456": { status: "Delivered" } });
  await assert.rejects(() => updateAdminPickupLocation({}, admin, { targetType: "legacy_order", targetId: "CHV-123456", pickupLocation: gps }, terminal), { code: "ORDER_TERMINAL" });
});

test("admin can save GPS on a legacy restaurant so new customer food orders inherit trusted pickup coordinates", async () => {
  const h = harness({ "restaurants/restaurant_123": { name: "Legacy Cafe", active: true, address: "Pickup Road" } });
  const result = await updateAdminPickupLocation({}, admin, { targetType: "legacy_restaurant", targetId: "restaurant_123", pickupLocation: gps }, h);
  assert.equal(result.ok, true);
  assert.equal(h.writes[0].path, "restaurants/restaurant_123");
  assert.deepEqual(h.writes[0].value.pickupLocation, gps);
  assert.equal(h.writes[0].value.serviceAreaId, null);
});


test("Admin pickup GPS update preserves an existing service area when the field is omitted", async () => {
  const h = harness({ "restaurants/restaurant_123": { name: "Legacy Cafe", active: true, serviceAreaId: "ctg-central" }, "serviceZones/ctg-central": { active: true } });
  const result = await updateAdminPickupLocation({}, admin, { targetType: "legacy_restaurant", targetId: "restaurant_123", pickupLocation: gps }, h);
  assert.equal(result.serviceAreaId, "ctg-central");
  assert.equal(h.writes[0].value.serviceAreaId, "ctg-central");
});
