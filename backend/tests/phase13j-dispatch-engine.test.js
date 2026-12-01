import test from "node:test";
import assert from "node:assert/strict";
import { processNeedsCandidateJobs } from "../functions/_shared/logistics/dispatch-engine.js";

function fakeTx(documents, writes) {
  return {
    async get(path) { return documents[path] ?? null; },
    patch(path, value) { writes.push({ type: "patch", path, value }); },
    set(path, value) { writes.push({ type: "set", path, value }); },
    create(path, value) { writes.push({ type: "create", path, value }); },
    delete(path) { writes.push({ type: "delete", path }); }
  };
}

test("Phase 13J: timeout retry does not dispatch while Admin has auto dispatch disabled", async () => {
  const docs = {
    "deliveries/d1": { deliveryId: "d1", status: "expired", source: "legacy_order", trackingNumber: "CHV-ABC234", orderKey: "legacy_CHV-ABC234", riderUid: "r1" },
    "orders/CHV-ABC234": { status: "Order Received", pickupLocation: { latitude: 22.3, longitude: 91.8 } },
    "config/riderSystem": { autoDispatchEnabled: false }
  };
  const client = {
    async list(path) { return path === "dispatchJobs" ? [{ id: "d1", deliveryId: "d1", state: "needs_candidate", previousRiderUid: "r1" }] : []; },
    async get(path) { return docs[path] ?? null; }
  };
  const writes = [];
  const result = await processNeedsCandidateJobs({}, { client, runTransaction: async (_env, cb) => cb(fakeTx(docs, writes)) });
  assert.equal(result.results[0].outcome, "auto_dispatch_disabled");
  assert.equal(writes.length, 0);
});

test("Phase 13J: no eligible rider moves retry job to Admin queue, never creates an offer", async () => {
  const docs = {
    "deliveries/d2": { deliveryId: "d2", status: "expired", source: "legacy_order", trackingNumber: "CHV-ABC235", orderKey: "legacy_CHV-ABC235", riderUid: "r1" },
    "orders/CHV-ABC235": { status: "Order Received", pickupLocation: { latitude: 22.3, longitude: 91.8 } },
    "config/riderSystem": { autoDispatchEnabled: true, maxActiveOrders: 2, dispatchRadiusKm: 10 },
    "dispatchJobs/d2": { deliveryId: "d2", state: "needs_candidate", attempt: 1 }
  };
  const client = {
    async list(path) { return path === "dispatchJobs" ? [{ id: "d2", deliveryId: "d2", state: "needs_candidate", previousRiderUid: "r1" }] : path === "riders" ? [] : []; },
    async get(path) { return docs[path] ?? null; }
  };
  const writes = [];
  const result = await processNeedsCandidateJobs({}, { client, runTransaction: async (_env, cb) => cb(fakeTx(docs, writes)) });
  assert.equal(result.results[0].outcome, "waiting_admin");
  const jobPatch = writes.find(write => write.path === "dispatchJobs/d2")?.value;
  assert.equal(jobPatch.state, "waiting_admin");
  assert.equal(jobPatch.reason, "no_eligible_rider");
  assert.equal(writes.some(write => write.path.startsWith("deliveries/") || write.path.startsWith("riderActiveAssignments/")), false);
});

test("Phase 13J: commits a retry offer only after transaction revalidation", async () => {
  const now = new Date("2026-11-28T06:00:00.000Z");
  const docs = {
    "deliveries/d3": { deliveryId: "d3", status: "expired", source: "legacy_order", trackingNumber: "CHV-ABC236", orderKey: "legacy_CHV-ABC236", riderUid: "old-rider" },
    "orders/CHV-ABC236": { status: "Order Received", pickupLocation: { latitude: 22.3, longitude: 91.8 } },
    "config/riderSystem": { autoDispatchEnabled: true, maxActiveOrders: 2, dispatchRadiusKm: 10, offerTimeoutSeconds: 20 },
    "dispatchJobs/d3": { deliveryId: "d3", state: "needs_candidate", previousRiderUid: "old-rider", attempt: 1 },
    "riders/new-rider": { riderUid: "new-rider", status: "active", online: true, verification: { status: "approved" }, serviceAreaIds: ["area-1"], phone: "01700000000" },
    "riderPresence/new-rider": { online: true, location: { latitude: 22.301, longitude: 91.801 }, locationUpdatedAt: now.toISOString() }
  };
  const client = {
    async list(path) { return path === "dispatchJobs" ? [{ id: "d3", deliveryId: "d3", state: "needs_candidate", previousRiderUid: "old-rider", attempt: 1 }] : path === "riders" ? [{ ...docs["riders/new-rider"], id: "new-rider" }] : []; },
    async get(path) { return docs[path] ?? null; }
  };
  const writes = [];
  const pushCalls = [];
  const result = await processNeedsCandidateJobs({}, { client, now: () => now, sendPush: async (_env, payload) => { pushCalls.push(payload); return { sent: true }; }, runTransaction: async (_env, cb) => cb(fakeTx(docs, writes)) });
  assert.equal(result.results[0].outcome, "offered");
  assert.equal(result.results[0].riderUid, "new-rider");
  assert.deepEqual(pushCalls, [{ deliveryId: "d3", riderUid: "new-rider" }]);
  assert.deepEqual(result.results[0].notification, { sent: true });
  assert.ok(writes.some(write => write.path === "deliveries/d3" && write.value.status === "offered"));
  assert.ok(writes.some(write => write.path === "riderActiveAssignments/new-rider"));
  assert.ok(writes.some(write => write.path === "dispatchJobs/d3" && write.value.state === "offered"));
  assert.ok(writes.some(write => write.path === "orders/CHV-ABC236" && write.value.riderId === "new-rider"));
});

test("Phase 13K: first-attempt queued delivery is offered from the atomic initial dispatch job", async () => {
  const now = new Date("2026-11-28T06:30:00.000Z");
  const docs = {
    "deliveries/auto_CHV-ABC237": { deliveryId: "auto_CHV-ABC237", status: "queued", source: "legacy_order", trackingNumber: "CHV-ABC237", orderKey: "legacy_CHV-ABC237", riderUid: null },
    "orders/CHV-ABC237": { status: "Order Received", pickupLocation: { latitude: 22.3, longitude: 91.8 } },
    "config/riderSystem": { autoDispatchEnabled: true, maxActiveOrders: 1, dispatchRadiusKm: 10, offerTimeoutSeconds: 20 },
    "dispatchJobs/auto_CHV-ABC237": { deliveryId: "auto_CHV-ABC237", state: "needs_candidate", attempt: 0, reason: "initial_dispatch" },
    "riders/first-rider": { riderUid: "first-rider", status: "active", online: true, verification: { status: "approved" }, serviceAreaIds: [] },
    "riderPresence/first-rider": { online: true, location: { latitude: 22.301, longitude: 91.801 }, locationUpdatedAt: now.toISOString() }
  };
  const client = {
    async list(path) { return path === "dispatchJobs" ? [{ id: "auto_CHV-ABC237", deliveryId: "auto_CHV-ABC237", state: "needs_candidate", attempt: 0 }] : path === "riders" ? [{ ...docs["riders/first-rider"], id: "first-rider" }] : []; },
    async get(path) { return docs[path] ?? null; }
  };
  const writes = [];
  const result = await processNeedsCandidateJobs({}, { client, now: () => now, runTransaction: async (_env, cb) => cb(fakeTx(docs, writes)) });
  assert.equal(result.results[0].outcome, "offered");
  assert.equal(result.results[0].riderUid, "first-rider");
  assert.ok(writes.some(write => write.path === "deliveries/auto_CHV-ABC237" && write.value.status === "offered"));
  assert.ok(writes.some(write => write.path === "dispatchJobs/auto_CHV-ABC237" && write.value.state === "offered"));
});
