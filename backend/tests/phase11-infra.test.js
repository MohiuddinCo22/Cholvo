import test from "node:test";
import assert from "node:assert/strict";
import { FakeFirestore, opts, parseFieldPath } from "./helpers/fake-firestore.js";
import { runTransaction } from "../functions/_shared/firestore/transaction.js";
import { FirestoreApiError } from "../functions/_shared/firestore/errors.js";
import { dispatchDelivery, decideDelivery } from "../functions/_shared/logistics/service.js";

const env = {};
const T0 = new Date("2026-11-23T10:00:00.000Z");

// ------------------------------------------------------------------ makePatchWrite
test("patch: nested path changes only that key and keeps sibling Timestamps as timestampValue", async () => {
  const fake = new FakeFirestore().seed("orders/CHV-ABC234", { status: "Order Received", stageTimes: { ACCEPTED: T0 } });
  await runTransaction(env, async tx => { await tx.get("orders/CHV-ABC234"); tx.patch("orders/CHV-ABC234", { "stageTimes.GOING_TO_PICKUP": T0, status: "Picked Up" }); }, opts(fake));
  const raw = fake.raw("orders/CHV-ABC234");
  assert.equal(raw.stageTimes.mapValue.fields.ACCEPTED.timestampValue, T0.toISOString(), "old sibling must stay a timestamp");
  assert.ok(raw.stageTimes.mapValue.fields.GOING_TO_PICKUP.timestampValue);
  assert.equal(raw.status.stringValue, "Picked Up");
});

test("patch: creates the parent map when it does not exist", async () => {
  const fake = new FakeFirestore().seed("tracking/CHV-ABC234", { status: "Order Received" });
  await runTransaction(env, async tx => { await tx.get("tracking/CHV-ABC234"); tx.patch("tracking/CHV-ABC234", { "times.Picked Up": "23 Nov, 3:05 pm" }); }, opts(fake));
  assert.equal(fake.plain("tracking/CHV-ABC234").times["Picked Up"], "23 Nov, 3:05 pm");
});

test("patch: backtick, backslash and space in field names round-trip through the update mask", async () => {
  const fake = new FakeFirestore();
  const write = fake.makePatchWrite("orders/CHV-ABC234", { "a`b.c\\d": 1, "x y.z": 2 });
  assert.deepEqual(write.updateMask.fieldPaths.map(parseFieldPath), [["a`b", "c\\d"], ["x y", "z"]]);
  fake.seed("orders/CHV-ABC234", { keep: true });
  await fake.commit([write]);
  const raw = fake.raw("orders/CHV-ABC234");
  assert.equal(raw["a`b"].mapValue.fields["c\\d"].integerValue, "1");
  assert.equal(raw["x y"].mapValue.fields.z.integerValue, "2");
  assert.equal(raw.keep.booleanValue, true);
});

test("patch: rejects empty, conflicting and reserved paths", () => {
  const fake = new FakeFirestore();
  assert.throws(() => fake.makePatchWrite("orders/CHV-ABC234", {}), /cannot be empty/);
  assert.throws(() => fake.makePatchWrite("orders/CHV-ABC234", { a: 1, "a.b": 2 }), /Conflicting/);
  assert.throws(() => fake.makePatchWrite("orders/CHV-ABC234", { "a.b": 2, a: 1 }), /Conflicting/);
  assert.throws(() => fake.makePatchWrite("orders/CHV-ABC234", { "a..b": 1 }), /Invalid Firestore field path/);
  assert.throws(() => fake.makePatchWrite("orders/CHV-ABC234", { "__name__": 1 }), /Invalid Firestore field path/);
});

test("patch: on a missing document fails with NOT_FOUND and writes nothing", async () => {
  const fake = new FakeFirestore();
  await assert.rejects(runTransaction(env, async tx => { tx.patch("orders/CHV-ABC234", { status: "x" }); }, opts(fake)), e => e.code === "NOT_FOUND");
  assert.equal(fake.exists("orders/CHV-ABC234"), false);
});

// ------------------------------------------------------------------ transactions: conflict / retry / failure
test("mvcc: concurrent read-modify-write transactions both apply via ABORTED retry (no lost update)", async () => {
  const fake = new FakeFirestore().seed("counters/c", { n: 0 });
  const inc = () => runTransaction(env, async tx => { const d = await tx.get("counters/c"); tx.update("counters/c", { n: d.n + 1 }); }, opts(fake));
  await Promise.all([inc(), inc(), inc()]);
  assert.equal(fake.plain("counters/c").n, 3);
  assert.ok(fake.stats.aborts >= 1, "at least one conflict must have been detected and retried");
});

test("mvcc: a conflicting transaction that exhausts its retries fails and leaves no partial write", async () => {
  const fake = new FakeFirestore().seed("counters/c", { n: 0 });
  for (let i = 0; i < 3; i++) fake.abortNextCommit();
  await assert.rejects(runTransaction(env, async tx => { await tx.get("counters/c"); tx.update("counters/c", { n: 9 }); tx.create("counters/other", { x: 1 }); }, { ...opts(fake), maxAttempts: 3 }), e => e.code === "ABORTED");
  assert.equal(fake.plain("counters/c").n, 0);
  assert.equal(fake.exists("counters/other"), false);
});

test("failed transaction: a non-retryable commit error is not retried and nothing is applied", async () => {
  const fake = new FakeFirestore().seed("counters/c", { n: 0 });
  fake.failNextCommit(new FirestoreApiError("boom", { status: 500, code: "INTERNAL" }));
  let attempts = 0;
  await assert.rejects(runTransaction(env, async tx => { attempts++; await tx.get("counters/c"); tx.update("counters/c", { n: 1 }); }, opts(fake)), e => e.code === "INTERNAL");
  assert.equal(attempts, 1);
  assert.equal(fake.plain("counters/c").n, 0);
});

test("failed transaction: an error thrown inside the callback rolls back queued writes", async () => {
  const fake = new FakeFirestore();
  await assert.rejects(runTransaction(env, async tx => { tx.create("a/doc00001", { x: 1 }); throw new Error("nope"); }, opts(fake)));
  assert.equal(fake.exists("a/doc00001"), false);
  assert.ok(fake.stats.rollbacks >= 1);
});

test("commit is atomic: a failed precondition in a multi-write commit applies none of the writes", async () => {
  const fake = new FakeFirestore().seed("a/exists001", { x: 1 });
  await assert.rejects(runTransaction(env, async tx => { tx.create("a/new000001", { x: 1 }); tx.create("a/exists001", { x: 2 }); }, opts(fake)), e => e.code === "ALREADY_EXISTS");
  assert.equal(fake.exists("a/new000001"), false);
  assert.equal(fake.plain("a/exists001").x, 1);
});

// ------------------------------------------------------------------ dispatch atomicity
const admin = { uid: "admin-user-0001", role: "admin", email: "ops@cholvo.test", permissions: [] };
const rider = n => ({ riderUid: `rider-user-000${n}`, status: "active", online: true, displayName: `Rider ${n}`, phone: "+8801700000000", verification: { status: "approved" } });
function world() {
  const fake = new FakeFirestore();
  fake.seed("riders/rider-user-0001", rider(1)).seed("riders/rider-user-0002", rider(2));
  fake.seed("orders/CHV-ABC234", { tn: "CHV-ABC234", type: "book", status: "Order Received", merchantUid: null, createdAt: T0, vendor: "A", phone: "01711111111", ownerUid: "cust-user-0001" });
  fake.seed("orders/CHV-DEF567", { tn: "CHV-DEF567", type: "book", status: "Order Received", merchantUid: null, createdAt: T0 });
  fake.seed("tracking/CHV-ABC234", { status: "Order Received", updatedAt: T0 });
  fake.seed("merchantOrders/mo-000001", { merchantOrderId: "mo-000001", orderId: "order-000001", merchantId: "merchant-000001", branchId: "branch-000001", customerUid: "cust-user-0001", status: "accepted" });
  fake.seed("merchants/merchant-000001", { merchantId: "merchant-000001", ownerUid: "merchant-owner-0001", status: "active", schemaVersion: 1 });
  return fake;
}
const deliveries = fake => fake.list_("deliveries");
const dispatchLegacy = (fake, riderUid, extra = {}, tn = "CHV-ABC234") => dispatchDelivery(env, admin, null, { trackingNumber: tn, riderUid }, { ...opts(fake), ...extra });

test("dispatch: legacy order is projected onto orders/{tn} and a lock + delivery are created atomically", async () => {
  const fake = world();
  const res = await dispatchLegacy(fake, "rider-user-0001");
  assert.equal(res.status, 201); assert.equal(res.delivery.source, "legacy_order"); assert.equal(res.delivery.trackingNumber, "CHV-ABC234");
  const order = fake.plain("orders/CHV-ABC234");
  assert.equal(order.riderId, "rider-user-0001"); assert.equal(order.riderStage, "ASSIGNED"); assert.equal(order.riderPhone, "01700000000");
  assert.equal(fake.raw("orders/CHV-ABC234").riderAssignedAt.timestampValue.length > 10, true);
  assert.equal(fake.plain("orderDeliveryLocks/legacy_CHV-ABC234").deliveryId, res.delivery.deliveryId);
  assert.equal(fake.plain("riderActiveAssignments/rider-user-0001").deliveryId, res.delivery.deliveryId);
  assert.equal(fake.list_("orders/CHV-ABC234/statusHistory").length, 1);
});

test("dispatch: two riders racing for the SAME legacy order -> exactly one succeeds", async () => {
  const fake = world();
  const results = await Promise.allSettled([dispatchLegacy(fake, "rider-user-0001"), dispatchLegacy(fake, "rider-user-0002")]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  const lost = results.find(r => r.status === "rejected");
  assert.equal(lost.reason.code, "ORDER_ALREADY_DISPATCHED");
  assert.equal(deliveries(fake).length, 1);
  assert.ok(fake.stats.aborts >= 1, "the loser must have lost an optimistic-concurrency conflict, not just run later");
});

test("dispatch: five concurrent attempts on the same Phase 9 merchant order -> exactly one delivery", async () => {
  const fake = world(); const owner = { uid: "merchant-owner-0001", role: "merchant", permissions: [] };
  for (let i = 3; i <= 5; i++) fake.seed(`riders/rider-user-000${i}`, rider(i));
  const attempts = [1, 2, 3, 4, 5].map(n => dispatchDelivery(env, owner, "mo-000001", { riderUid: `rider-user-000${n}` }, opts(fake)));
  const results = await Promise.allSettled(attempts);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  assert.ok(results.filter(r => r.status === "rejected").every(r => r.reason.code === "ORDER_ALREADY_DISPATCHED"));
  assert.equal(deliveries(fake).length, 1);
  assert.equal(fake.list_("riderActiveAssignments").length, 1);
});

test("dispatch: one rider racing for two different orders -> exactly one succeeds (RIDER_BUSY)", async () => {
  const fake = world();
  const results = await Promise.allSettled([dispatchLegacy(fake, "rider-user-0001", {}, "CHV-ABC234"), dispatchLegacy(fake, "rider-user-0001", {}, "CHV-DEF567")]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(results.find(r => r.status === "rejected").reason.code, "RIDER_BUSY");
  assert.equal(deliveries(fake).length, 1);
});

test("dispatch: sequential duplicate is rejected and the first assignment is untouched", async () => {
  const fake = world();
  const first = await dispatchLegacy(fake, "rider-user-0001");
  await assert.rejects(dispatchLegacy(fake, "rider-user-0002"), e => e.code === "ORDER_ALREADY_DISPATCHED");
  assert.equal(fake.plain("orders/CHV-ABC234").riderId, "rider-user-0001");
  assert.equal(fake.plain("orderDeliveryLocks/legacy_CHV-ABC234").deliveryId, first.delivery.deliveryId);
});

test("dispatch: failed commit leaves no lock, delivery, rider lock or order projection", async () => {
  const fake = world();
  fake.failNextCommit(new FirestoreApiError("boom", { status: 500, code: "INTERNAL" }));
  await assert.rejects(dispatchLegacy(fake, "rider-user-0001"));
  assert.equal(deliveries(fake).length, 0); assert.equal(fake.exists("orderDeliveryLocks/legacy_CHV-ABC234"), false);
  assert.equal(fake.exists("riderActiveAssignments/rider-user-0001"), false); assert.equal(fake.plain("orders/CHV-ABC234").riderId, undefined);
  const retry = await dispatchLegacy(fake, "rider-user-0001"); assert.equal(retry.status, 201);
});

test("dispatch: a transient ABORTED is retried transparently and still yields one delivery", async () => {
  const fake = world(); fake.abortNextCommit();
  const res = await dispatchLegacy(fake, "rider-user-0001");
  assert.equal(res.status, 201); assert.equal(deliveries(fake).length, 1);
});

// ------------------------------------------------------------------ idempotency
const idem = (key, hash = "a".repeat(64)) => ({ idempotency: { key, requestHash: hash } });

test("idempotency: same key + same request replays the stored response and creates no second delivery", async () => {
  const fake = world();
  const first = await dispatchLegacy(fake, "rider-user-0001", idem("key-00000001"));
  const second = await dispatchLegacy(fake, "rider-user-0001", idem("key-00000001"));
  assert.equal(first.replayed, false); assert.equal(second.replayed, true);
  assert.equal(second.body.delivery.deliveryId, first.delivery.deliveryId);
  assert.equal(deliveries(fake).length, 1);
});

test("idempotency: concurrent requests with the same key create exactly one delivery and both get the same id", async () => {
  const fake = world();
  const [a, b] = await Promise.all([dispatchLegacy(fake, "rider-user-0001", idem("key-00000002")), dispatchLegacy(fake, "rider-user-0001", idem("key-00000002"))]);
  assert.equal(deliveries(fake).length, 1);
  assert.equal(a.body.delivery.deliveryId, b.body.delivery.deliveryId);
  assert.deepEqual([a.replayed, b.replayed].sort(), [false, true]);
});

test("idempotency: reusing a key for a different request is rejected (409) and dispatches nothing", async () => {
  const fake = world();
  await dispatchLegacy(fake, "rider-user-0001", idem("key-00000003", "a".repeat(64)));
  await assert.rejects(dispatchLegacy(fake, "rider-user-0002", idem("key-00000003", "b".repeat(64)), "CHV-DEF567"), e => e.code === "IDEMPOTENCY_KEY_REUSED" && e.status === 409);
  assert.equal(deliveries(fake).length, 1);
});

test("idempotency: a failed dispatch is NOT recorded, so the same key can be retried", async () => {
  const fake = world();
  fake.seed("orders/CHV-GHJ789", { tn: "CHV-GHJ789", type: "book", status: "Picked Up", merchantUid: null, createdAt: T0 });
  await assert.rejects(dispatchLegacy(fake, "rider-user-0001", idem("key-00000004"), "CHV-GHJ789"), e => e.code === "ORDER_NOT_READY_FOR_DISPATCH");
  assert.equal(fake.list_("idempotencyRecords").length, 0);
});

// ------------------------------------------------------------------ expired / stale locks
const past = new Date(Date.now() - 5 * 60 * 1000);
function seedLive(fake, { riderUid, deliveryId, status, expiresAt, tn = "CHV-ABC234" }) {
  fake.seed(`deliveries/${deliveryId}`, { deliveryId, source: "legacy_order", orderKey: `legacy_${tn}`, orderId: tn, trackingNumber: tn, riderUid, status, stage: status, assignment: { offeredAt: past, expiresAt, respondedAt: null } });
  fake.seed(`orderDeliveryLocks/legacy_${tn}`, { orderKey: `legacy_${tn}`, deliveryId, riderUid, status });
  fake.seed(`riderActiveAssignments/${riderUid}`, { riderUid, deliveryId, status });
}

test("expired offer: the order can be re-dispatched to another rider; old delivery -> expired, old rider freed", async () => {
  const fake = world(); seedLive(fake, { riderUid: "rider-user-0001", deliveryId: "delivery-old001", status: "offered", expiresAt: past });
  const res = await dispatchLegacy(fake, "rider-user-0002");
  assert.equal(res.status, 201);
  assert.equal(fake.plain("deliveries/delivery-old001").status, "expired");
  assert.equal(fake.exists("riderActiveAssignments/rider-user-0001"), false);
  assert.equal(fake.plain("orderDeliveryLocks/legacy_CHV-ABC234").deliveryId, res.delivery.deliveryId);
});

test("expired offer: the SAME rider can be re-dispatched the same order (no double-close of one delivery)", async () => {
  const fake = world(); seedLive(fake, { riderUid: "rider-user-0001", deliveryId: "delivery-old002", status: "offered", expiresAt: past });
  const res = await dispatchLegacy(fake, "rider-user-0001");
  assert.equal(res.status, 201); assert.equal(fake.plain("deliveries/delivery-old002").status, "expired");
  assert.equal(fake.plain("riderActiveAssignments/rider-user-0001").deliveryId, res.delivery.deliveryId);
});

test("unexpired offer still blocks re-dispatch", async () => {
  const fake = world(); seedLive(fake, { riderUid: "rider-user-0001", deliveryId: "delivery-old003", status: "offered", expiresAt: new Date(Date.now() + 60000) });
  await assert.rejects(dispatchLegacy(fake, "rider-user-0002"), e => e.code === "ORDER_ALREADY_DISPATCHED");
});

test("accepted delivery whose legacy order was cancelled no longer blocks the rider (stale lock reclaimed as cancelled)", async () => {
  const fake = world();
  fake.seed("orders/CHV-OLD234", { tn: "CHV-OLD234", type: "book", status: "Cancelled", riderId: "rider-user-0001", createdAt: T0 });
  seedLive(fake, { riderUid: "rider-user-0001", deliveryId: "delivery-old004", status: "accepted", expiresAt: past, tn: "CHV-OLD234" });
  const res = await dispatchLegacy(fake, "rider-user-0001");
  assert.equal(res.status, 201); assert.equal(fake.plain("deliveries/delivery-old004").status, "cancelled");
});

test("delivered order can never be dispatched again", async () => {
  const fake = world(); seedLive(fake, { riderUid: "rider-user-0001", deliveryId: "delivery-done01", status: "delivered", expiresAt: past });
  fake.seed("orders/CHV-ABC234", { tn: "CHV-ABC234", type: "book", status: "Order Received", createdAt: T0 });
  await assert.rejects(dispatchLegacy(fake, "rider-user-0002"), e => e.code === "ORDER_ALREADY_DELIVERED");
});

test("rejected previous delivery frees the order for a new rider", async () => {
  const fake = world(); seedLive(fake, { riderUid: "rider-user-0001", deliveryId: "delivery-rej001", status: "rejected", expiresAt: past });
  fake.docs.delete("riderActiveAssignments/rider-user-0001");
  const res = await dispatchLegacy(fake, "rider-user-0002"); assert.equal(res.status, 201);
});

test("Phase 13: admin-configured rider capacity allows multiple live assignments and blocks the next", async () => {
  const fake = world();
  fake.seed("config/riderSystem", { maxActiveOrders: 2 });
  const first = await dispatchLegacy(fake, "rider-user-0001", {}, "CHV-ABC234");
  const second = await dispatchLegacy(fake, "rider-user-0001", {}, "CHV-DEF567");
  const index = fake.plain("riderActiveAssignments/rider-user-0001");
  assert.equal(index.schemaVersion, 2);
  assert.equal(index.activeCount, 2);
  assert.equal(Object.keys(index.assignments).length, 2);
  assert.equal(index.deliveryId, first.delivery.deliveryId, "legacy deliveryId mirror remains populated");
  fake.seed("orders/CHV-JKL567", { tn: "CHV-JKL567", type: "book", status: "Order Received", merchantUid: null, createdAt: T0 });
  await assert.rejects(dispatchLegacy(fake, "rider-user-0001", {}, "CHV-JKL567"), e => e.code === "RIDER_BUSY");
  assert.equal(deliveries(fake).length, 2);
  assert.ok(index.assignments[second.delivery.deliveryId]);
});


test("Phase 13: rejecting one of multiple assignments releases only that delivery slot", async () => {
  const fake = world();
  fake.seed("config/riderSystem", { maxActiveOrders: 2 });
  const first = await dispatchLegacy(fake, "rider-user-0001", {}, "CHV-ABC234");
  const second = await dispatchLegacy(fake, "rider-user-0001", {}, "CHV-DEF567");
  const riderUser = { uid: "rider-user-0001", role: "customer" };
  await decideDelivery(env, riderUser, first.delivery.deliveryId, { decision: "reject", reason: "Cannot take this order" }, opts(fake));
  const index = fake.plain("riderActiveAssignments/rider-user-0001");
  assert.equal(index.activeCount, 1);
  assert.equal(index.deliveryId, second.delivery.deliveryId);
  assert.equal(index.assignments[second.delivery.deliveryId].status, "offered");
  assert.equal(index.assignments[first.delivery.deliveryId], undefined);
});
