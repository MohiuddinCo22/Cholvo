import test from "node:test";
import assert from "node:assert/strict";
import { FakeFirestore, opts } from "./helpers/fake-firestore.js";
import { getDispatchSettings, updateDispatchSettings } from "../functions/_shared/admin/dispatch-settings.js";

const admin = { uid: "admin-user-0001", role: "admin" };
const rider = { uid: "rider-user-0001", role: "rider" };
const env = {};

test("Phase 13: dispatch settings are admin-only and return safe defaults", async () => {
  const fake = new FakeFirestore();
  assert.deepEqual((await getDispatchSettings(env, admin, opts(fake))).settings, {
    autoDispatchEnabled: false, maxActiveOrders: 1, offerTimeoutSeconds: 20, dispatchRadiusKm: 10
  });
  await assert.rejects(getDispatchSettings(env, rider, opts(fake)), e => e.code === "ADMIN_ONLY");
});

test("Phase 13: admin can update capacity and timeout; partial update preserves other settings and audits", async () => {
  const fake = new FakeFirestore();
  const result = await updateDispatchSettings(env, admin, { maxActiveOrders: 3, autoDispatchEnabled: true }, opts(fake));
  assert.equal(result.settings.maxActiveOrders, 3);
  assert.equal(result.settings.autoDispatchEnabled, true);
  const partial = await updateDispatchSettings(env, admin, { offerTimeoutSeconds: 25 }, opts(fake));
  assert.equal(partial.settings.maxActiveOrders, 3);
  assert.equal(partial.settings.autoDispatchEnabled, true);
  assert.equal(partial.settings.offerTimeoutSeconds, 25);
  assert.equal(fake.list_("adminAuditLogs").length, 2);
});

test("Phase 13: dispatch settings reject invalid capacity, timeout, and unknown fields", async () => {
  const fake = new FakeFirestore();
  await assert.rejects(updateDispatchSettings(env, admin, { maxActiveOrders: 0 }, opts(fake)), e => e.code === "INVALID_SETTINGS");
  await assert.rejects(updateDispatchSettings(env, admin, { offerTimeoutSeconds: 5 }, opts(fake)), e => e.code === "INVALID_SETTINGS");
  await assert.rejects(updateDispatchSettings(env, admin, { dangerous: true }, opts(fake)), e => e.code === "INVALID_SETTINGS");
  assert.equal(fake.exists("config/riderSystem"), false);
});
