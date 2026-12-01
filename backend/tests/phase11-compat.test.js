import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FakeFirestore, opts } from "./helpers/fake-firestore.js";
import * as L from "../functions/_shared/compat/legacy-schema.js";
import { COLLECTION_MAP, LEGACY_COLLECTIONS } from "../functions/_shared/compat/collection-map.js";
import { createLegacyParcel, parseLegacyParcel, generateTrackingNumber } from "../functions/_shared/compat/parcels.js";
import { decideLegacyFoodOrder, parseFoodDecision } from "../functions/_shared/compat/food-orders.js";
import {
  registerRider, getRiderProfile, reviewRiderKyc, setRiderAvailability, updateRiderLocation, dispatchDelivery, decideDelivery,
  reportDeliveryStage, confirmPickup, confirmDelivery, getCustomerTracking
} from "../functions/_shared/logistics/service.js";

const env = {}; const T0 = new Date("2026-11-23T10:00:00.000Z");
const admin = { uid: "admin-user-0001", role: "admin", email: "ops@cholvo.test", permissions: [] };
const riderUser = n => ({ uid: `rider-user-000${n}`, role: "customer", email: `0170000000${n}@rider.cholvo.app`, permissions: [] });
const customerUser = { uid: "cust-user-0001", role: "customer", email: "01711111111@cholvo.app", permissions: [] };
const merchantUser = { uid: "merch-user-0001", role: "customer", email: "m@x.test", permissions: [] };
const idem = (key, fake) => ({ key, requestHash: "c".repeat(64), _f: fake });

// =============================================================================================== legacy-schema (pure)
test("toLegacyPhone / phoneFromAuthEmail normalise Bangladeshi numbers and reject junk", () => {
  assert.equal(L.toLegacyPhone("+8801712345678"), "01712345678"); assert.equal(L.toLegacyPhone("8801712345678"), "01712345678");
  assert.equal(L.toLegacyPhone("01712-345 678"), "01712345678"); assert.equal(L.toLegacyPhone("+44 20 7946 0000"), null);
  assert.equal(L.toLegacyPhone(null), null); assert.equal(L.toLegacyPhone("0171234567"), null);
  assert.equal(L.phoneFromAuthEmail("01711111111@cholvo.app"), "01711111111");
  assert.equal(L.phoneFromAuthEmail("01711111111@rider.cholvo.app"), null, "rider login must not pass as customer");
  assert.equal(L.phoneFromAuthEmail("01711111111@rider.cholvo.app", "rider"), "01711111111");
  assert.equal(L.phoneFromAuthEmail("x@cholvo.app"), null);
});

test("isLegacyTn matches exactly the legacy rules pattern and never a Phase 9 id", () => {
  assert.equal(L.isLegacyTn("CHV-ABC234"), true);
  for (const bad of ["CHV-ABCIO0", "chv-abc234", "CHV-ABC23", "CHV-ABC2345", "ABC234", "0123456789abcdef0123456789abcdef", "", null, undefined]) assert.equal(L.isLegacyTn(bad), false, String(bad));
  for (let i = 0; i < 200; i++) assert.equal(L.isLegacyTn(generateTrackingNumber()), true);
});

test("normalizeLegacyOrder: field mapping per legacy type, ownership hints and non-legacy rejection", () => {
  const book = L.normalizeLegacyOrder({ type: "book", status: "Order Received", merchantUid: null, vendor: "Rahim", phone: "01711111111", pickup: "A", drop: "B", customerName: "Karim", customerPhone: "01822222222", cod: 500 }, "CHV-ABC234");
  assert.equal(book.orderType, "parcel"); assert.equal(book.ownerPhone, "01711111111"); assert.equal(book.dropoff.phone, "01822222222"); assert.equal(book.cod, 500); assert.equal(book.orderKey, "legacy_CHV-ABC234");
  const merchantBook = L.normalizeLegacyOrder({ type: "book", status: "Order Received", merchantUid: "m1", vendor: "Shop", phone: "01933333333" }, "CHV-ABC234");
  assert.equal(merchantBook.ownerPhone, null, "a merchant's vendor phone is not a customer ownership hint");
  const anything = L.normalizeLegacyOrder({ type: "order", status: "Order Received", merchantUid: null, name: "Rahim", phone: "01711111111", addr: "Road 1", product: "milk", from: "Shop X" }, "CHV-ABC234");
  assert.equal(anything.orderType, "anything"); assert.equal(anything.pickup.address, "Shop X"); assert.equal(anything.dropoff.address, "Road 1");
  const food = L.normalizeLegacyOrder({ type: "food", status: "Picked Up", merchantUid: "m1", customerPhone: "01711111111", restaurantName: "Kebab", address: "Z", foodOrderId: "fo1" }, "CHV-ABC234");
  assert.equal(food.orderType, "food"); assert.equal(food.pickup.name, "Kebab"); assert.equal(food.foodOrderId, "fo1"); assert.equal(food.canonicalStatus, "picked_up");
  assert.equal(L.normalizeLegacyOrder({ type: "book" }, "0123456789abcdef0123456789abcdef"), null); assert.equal(L.normalizeLegacyOrder(null, "CHV-ABC234"), null);
});

test("canonicalOrderStatus covers every legacy public status", () => {
  for (const s of L.LEGACY_PUBLIC_STATUSES) assert.notEqual(L.canonicalOrderStatus(s), "unknown", s);
  assert.equal(L.canonicalOrderStatus("???"), "unknown");
});

test("normalizeRider: legacy approvals map to ONE lifecycle; canonical status is authoritative and fails closed on drift", () => {
  const legacy = (o = {}) => L.normalizeRider({ name: "R", phone: "01700000000", approvalStatus: "APPROVED", active: true, isOnline: true, authUid: "u1", privacyAccepted: true, photo: "data:x", ...o }, "u1");
  assert.equal(legacy().status, "active"); assert.equal(legacy().online, true); assert.equal(legacy().verificationStatus, "legacy_approved");
  assert.equal(legacy({ active: false }).status, "suspended"); assert.equal(legacy({ approvalStatus: "BLOCKED" }).status, "suspended");
  assert.equal(legacy({ approvalStatus: "REJECTED" }).status, "rejected"); assert.equal(legacy({ approvalStatus: "PENDING" }).status, "pending_verification");
  assert.equal(legacy({ approvalStatus: undefined }).status, "pending_verification");
  assert.equal(legacy({ approvalStatus: "PENDING", isOnline: true }).online, false, "a non-active rider is never online");
  assert.equal(legacy({ privacyAccepted: undefined, photo: undefined }).verificationStatus, "legacy_unverified");
  assert.equal(legacy({ authUid: undefined }).hasLogin, false);
  const canon = (o = {}) => L.normalizeRider({ schemaVersion: 1, status: "active", online: true, approvalStatus: "APPROVED", active: true, ...o }, "u1");
  assert.equal(canon().status, "active"); assert.equal(canon().source, "canonical"); assert.equal(canon().drift, null);
  assert.equal(canon({ approvalStatus: "BLOCKED" }).status, "suspended"); assert.equal(canon({ approvalStatus: "BLOCKED" }).drift, "legacy_mirror_more_restrictive");
  assert.equal(canon({ active: false }).status, "suspended"); assert.equal(canon({ approvalStatus: "REJECTED" }).status, "rejected");
  assert.equal(canon({ status: "pending_verification", approvalStatus: "APPROVED" }).status, "pending_verification", "a legacy APPROVED mirror can never promote a canonical rider");
  assert.equal(canon({ status: "banana" }).status, "suspended"); assert.equal(canon({ status: "pending_verification", online: true }).online, false);
  assert.equal(L.normalizeRider(null, "u1"), null);
});

test("legacyRiderMirror and canonicalRiderUpgradePatch: mirrors are correct and the upgrade is additive and idempotent", () => {
  assert.deepEqual(L.legacyRiderMirror({ status: "active", online: true }), { approvalStatus: "APPROVED", active: true, isOnline: true });
  assert.deepEqual(L.legacyRiderMirror({ status: "suspended", online: true }), { approvalStatus: "BLOCKED", active: false, isOnline: false });
  assert.equal(L.legacyRiderMirror({ status: "verification_submitted", online: false }).approvalStatus, "PENDING");
  assert.equal(L.legacyRiderMirror({ status: "rejected", online: false }).approvalStatus, "REJECTED");
  const doc = { name: "Rafi", phone: "01700000000", approvalStatus: "APPROVED", active: true, isOnline: false, authUid: "u1", vehicleType: "Bike", city: "Chattogram", privacyAccepted: true, photo: "p" };
  const patch = L.canonicalRiderUpgradePatch(doc, "u1", T0);
  assert.equal(patch.schemaVersion, 1); assert.equal(patch.status, "active"); assert.equal(patch.vehicleType, "motorcycle"); assert.equal(patch.legacyVehicleType, "Bike");
  for (const k of ["approvalStatus", "active", "isOnline", "photo", "name", "authUid"]) assert.equal(k in patch, false, `must not touch legacy field ${k}`);
  assert.equal(patch.verification.source, "legacy_self_signup");
  assert.deepEqual(L.canonicalRiderUpgradePatch({ ...doc, ...patch }, "u1", T0).status, "active");
  assert.equal(L.mapLegacyVehicle("Cycle"), "bicycle"); assert.equal(L.mapLegacyVehicle("E-bike"), "other"); assert.equal(L.mapLegacyVehicle("x"), "other");
  assert.equal(L.legacyApprovalEvidence({ authUid: "u" }), "legacy_admin_created"); assert.equal(L.legacyApprovalEvidence({ name: "x" }), "legacy_no_login");
});

test("normalizeMerchant / normalizeFoodOrder / legacyTimeLabel", () => {
  assert.deepEqual(L.normalizeMerchant({ blocked: false }, "uid1"), { merchantId: "uid1", ownerUid: "uid1", active: true, source: "legacy", legacyBusinessType: null });
  assert.equal(L.normalizeMerchant({ blocked: true }, "uid1").active, false);
  assert.equal(L.normalizeMerchant({ }, "uid1").active, false, "legacy merchant without blocked:false is not active (matches approvedMerchant())");
  const c = L.normalizeMerchant({ schemaVersion: 1, merchantId: "m-1", ownerUid: "o1", status: "active" }, "m-1"); assert.equal(c.ownerUid, "o1"); assert.equal(c.source, "canonical");
  assert.equal(L.normalizeMerchant({ ownerUid: "o1", status: "suspended" }, "m-1").active, false);
  assert.equal(L.normalizeFoodOrder({ foodTotal: "120", deliveryFee: 30, items: "x" }, "f1").items.length, 0);
  assert.match(L.legacyTimeLabel(new Date("2026-11-23T10:05:00Z")), /23 Nov.*4:05/i, "rendered in Asia/Dhaka (UTC+6)");
});

test("collection map: every top-level collection in the legacy rules is mapped, strategies are valid", () => {
  const rules = readFileSync(new URL("../firestore/firestore.rules.legacy-reference", import.meta.url), "utf8");
  const found = [...rules.matchAll(/^\s*match \/(\w+)\/\{\w+\}\s*\{/gm)].map(m => m[1]);
  assert.ok(found.length >= 15);
  for (const name of found) assert.ok(LEGACY_COLLECTIONS.includes(name), `legacy collection "${name}" is missing from COLLECTION_MAP`);
  for (const row of COLLECTION_MAP) assert.ok(["keep-legacy", "shared-collection", "projection", "bridge"].includes(row.strategy), row.legacy);
});

// =============================================================================================== parcel adapter
const parcelWorld = () => new FakeFirestore()
  .seed("customers/cust-user-0001", { name: "Rahim", phone: "01711111111", createdAt: T0 })
  .seed("merchants/merch-user-0001", { blocked: false, businessName: "Shop" })
  .seed("merchants/merch-user-0002", { blocked: true });
const mk = (fake, user, body, key = "key-parcel-01") => createLegacyParcel(env, user, body, { key, requestHash: "d".repeat(64) }, opts(fake));
const bookBody = { type: "book", pickup: "Agrabad", drop: "GEC", customerName: "Karim", customerPhone: "01822222222", ptype: "Parcel", cod: 300 };

test("parcel adapter: customer order — server derives identity fields, writes orders+tracking+event, binds ownerUid", async () => {
  const fake = parcelWorld();
  const res = await mk(fake, customerUser, { ...bookBody, vendor: "SPOOFED", phone: "01999999999" });
  assert.equal(res.status, 201); const tn = res.body.order.trackingNumber; assert.ok(L.isLegacyTn(tn));
  const o = fake.plain(`orders/${tn}`);
  assert.equal(o.merchantUid, null); assert.equal(o.ownerUid, customerUser.uid); assert.equal(o.vendor, "Rahim"); assert.equal(o.phone, "01711111111"); assert.equal(o.status, "Order Received"); assert.equal(o.type, "book");
  assert.ok(fake.raw(`orders/${tn}`).createdAt.timestampValue); assert.equal(fake.plain(`tracking/${tn}`).status, "Order Received");
  assert.equal(fake.list_("orderEvents").length, 1); assert.equal(fake.list_("adminAuditLogs").length, 1);
});

test("parcel adapter: merchant order uses merchantUid; client-proposed tn is honoured; 'anything' order accepted", async () => {
  const fake = parcelWorld();
  const res = await mk(fake, merchantUser, { ...bookBody, tn: "CHV-QRS567", vendor: "Shop", phone: "01933333333" });
  assert.equal(res.body.order.trackingNumber, "CHV-QRS567"); assert.equal(fake.plain("orders/CHV-QRS567").merchantUid, merchantUser.uid); assert.equal(res.body.order.origin, "merchant");
  const any = await mk(fake, customerUser, { type: "order", addr: "Road 1", product: "Milk" }, "key-parcel-02");
  assert.equal(fake.plain(`orders/${any.body.order.trackingNumber}`).name, "Rahim");
});

test("parcel adapter: rejects blocked merchant, unknown user, food type, extra/privileged fields, bad values, taken tn", async () => {
  const fake = parcelWorld();
  await assert.rejects(mk(fake, { uid: "merch-user-0002" }, bookBody), e => e.code === "MERCHANT_BLOCKED" && e.status === 403);
  await assert.rejects(mk(fake, { uid: "nobody-0000001" }, bookBody), e => e.code === "PARCEL_CREATOR_NOT_ALLOWED");
  await assert.rejects(mk(fake, customerUser, { ...bookBody, type: "food" }), e => e.code === "INVALID_PARCEL_TYPE");
  for (const extra of [{ status: "Delivered" }, { riderId: "x" }, { merchantUid: "m" }, { ownerUid: "o" }, { createdAt: 1 }, { riderStage: "DELIVERED" }]) await assert.rejects(mk(fake, customerUser, { ...bookBody, ...extra }), e => e.code === "FIELD_NOT_ALLOWED", JSON.stringify(extra));
  await assert.rejects(mk(fake, customerUser, { ...bookBody, cod: -1 }), e => e.code === "INVALID_COD");
  await assert.rejects(mk(fake, customerUser, { ...bookBody, cod: "5" }), e => e.code === "INVALID_COD");
  await assert.rejects(mk(fake, customerUser, { ...bookBody, pickup: "x".repeat(301) }), e => e.code === "INVALID_INPUT");
  await assert.rejects(mk(fake, customerUser, { ...bookBody, tn: "bad" }), e => e.code === "INVALID_TRACKING_NUMBER");
  await assert.rejects(mk(fake, customerUser, { ...bookBody, photoCount: 9 }), e => e.code === "INVALID_INPUT");
  fake.seed("orders/CHV-TAK234", { tn: "CHV-TAK234" });
  await assert.rejects(mk(fake, customerUser, { ...bookBody, tn: "CHV-TAK234" }), e => e.code === "TRACKING_NUMBER_TAKEN" && e.status === 409);
  assert.throws(() => parseLegacyParcel(null)); assert.equal(fake.list_("orders").length, 1);
});


test("legacy parcel adapter accepts canonical pickup GPS and rejects invalid or extra coordinate fields", () => {
  const valid = parseLegacyParcel({ type: "book", pickup: "Agrabad", pickupLocation: { latitude: 22.335, longitude: 91.832 } });
  assert.deepEqual(valid.fields.pickupLocation, { latitude: 22.335, longitude: 91.832 });
  assert.throws(() => parseLegacyParcel({ type: "book", pickupLocation: { latitude: 100, longitude: 91 } }), e => e.code === "INVALID_PICKUP_LOCATION");
  assert.throws(() => parseLegacyParcel({ type: "order", pickupLocation: { latitude: 22, longitude: 91, address: "x" } }), e => e.code === "INVALID_PICKUP_LOCATION");
});

test("parcel adapter: Idempotency-Key replay creates exactly one order, even when concurrent; missing key is 400", async () => {
  const fake = parcelWorld();
  const [a, b] = await Promise.all([mk(fake, customerUser, bookBody, "key-parcel-03"), mk(fake, customerUser, bookBody, "key-parcel-03")]);
  assert.equal(fake.list_("orders").length, 1); assert.equal(a.body.order.trackingNumber, b.body.order.trackingNumber);
  const parcelDeliveryId = `auto_${a.body.order.trackingNumber}`;
  assert.equal(fake.plain(`deliveries/${parcelDeliveryId}`).status, "queued");
  assert.equal(fake.plain(`dispatchJobs/${parcelDeliveryId}`).state, "needs_candidate");
  await assert.rejects(createLegacyParcel(env, customerUser, bookBody, null, opts(fake)), e => e.code === "IDEMPOTENCY_REQUIRED" && e.status === 400);
  await assert.rejects(createLegacyParcel(env, null, bookBody, { key: "key-parcel-09", requestHash: "d".repeat(64) }, opts(fake)), e => e.status === 401);
});

// =============================================================================================== food-order bridge
const foodWorld = () => new FakeFirestore()
  .seed("merchants/merch-user-0001", { blocked: false }).seed("merchants/merch-user-0002", { blocked: true })
  .seed("foodOrders/foodOrder00000000001", { customerUid: "cust-user-0001", customerName: "Rahim", customerPhone: "01711111111", address: "Road 5", restaurantId: "merch-user-0001", restaurantName: "Kebab House", pickup: "Agrabad", merchantUid: "merch-user-0001", pickupLocation: { latitude: 22.335, longitude: 91.832 }, serviceAreaId: "ctg_core", items: [{ name: "Kebab", price: 100, qty: 2 }], foodTotal: 200, deliveryFee: 40, status: "placed", createdAt: T0 });
const FO = "foodOrder00000000001";
const decide = (fake, user, body, id = FO) => decideLegacyFoodOrder(env, user, id, body, opts(fake));

test("food bridge: accept atomically creates orders+tracking, links foodOrders.tn, with the legacy field shape", async () => {
  const fake = foodWorld(); const res = await decide(fake, merchantUser, { decision: "accept" });
  assert.equal(res.status, 201); const tn = res.body.trackingNumber; const o = fake.plain(`orders/${tn}`);
  assert.equal(o.type, "food"); assert.deepEqual(o.pickupLocation, { latitude: 22.335, longitude: 91.832 }); assert.equal(o.serviceAreaId, "ctg_core"); assert.equal(o.cod, 240); assert.equal(o.items, "Kebab x2"); assert.equal(o.merchantUid, "merch-user-0001"); assert.equal(o.ownerUid, "cust-user-0001"); assert.equal(o.foodOrderId, FO); assert.equal(o.status, "Order Received");
  assert.equal(fake.plain(`foodOrders/${FO}`).status, "accepted"); assert.equal(fake.plain(`foodOrders/${FO}`).tn, tn); assert.equal(fake.plain(`tracking/${tn}`).status, "Order Received");
  const deliveryId = `auto_${tn}`;
  assert.equal(fake.plain(`deliveries/${deliveryId}`).status, "queued");
  assert.equal(fake.plain(`deliveries/${deliveryId}`).orderKey, `legacy_${tn}`);
  assert.equal(fake.plain(`dispatchJobs/${deliveryId}`).state, "needs_candidate");
  assert.equal(fake.plain(`dispatchJobs/${deliveryId}`).reason, "initial_dispatch");
  assert.equal(fake.raw(`foodOrders/${FO}`).createdAt.timestampValue, T0.toISOString(), "untouched fields keep their Timestamp type");
});

test("food bridge: double and concurrent accept create ONE delivery order; same tn returned", async () => {
  const fake = foodWorld();
  const rs = await Promise.all([decide(fake, merchantUser, { decision: "accept" }), decide(fake, merchantUser, { decision: "accept" }), decide(fake, merchantUser, { decision: "accept" })]);
  assert.equal(fake.list_("orders").length, 1);
  assert.equal(new Set(rs.map(r => r.trackingNumber || r.body.trackingNumber)).size, 1);
  assert.equal((await decide(fake, merchantUser, { decision: "accept" })).replayed, true);
  assert.equal(fake.list_("deliveries").length, 1);
  assert.equal(fake.list_("dispatchJobs").length, 1);
});

test("food bridge: authorization and state machine", async () => {
  await assert.rejects(decide(foodWorld(), { uid: "other-merch-001" }, { decision: "accept" }), e => e.code === "ORDER_SCOPE_DENIED");
  await assert.rejects(decide(foodWorld(), { uid: "cust-user-0001" }, { decision: "accept" }), e => e.code === "ORDER_SCOPE_DENIED", "the customer cannot accept their own order");
  const blocked = foodWorld().seed("foodOrders/foodOrder00000000002", { merchantUid: "merch-user-0002", status: "placed", items: [] });
  await assert.rejects(decide(blocked, { uid: "merch-user-0002" }, { decision: "accept" }, "foodOrder00000000002"), e => e.code === "MERCHANT_BLOCKED");
  await assert.rejects(decide(foodWorld(), merchantUser, { decision: "reject" }), e => e.code === "REJECTION_REASON_REQUIRED");
  await assert.rejects(decide(foodWorld(), merchantUser, { decision: "ready" }), e => e.code === "FOOD_ORDER_NOT_ACCEPTED");
  await assert.rejects(decide(foodWorld(), merchantUser, { decision: "accept", status: "x" }), e => e.code === "FIELD_NOT_ALLOWED");
  await assert.rejects(decide(foodWorld(), merchantUser, { decision: "nope" }), e => e.code === "INVALID_DECISION");
  await assert.rejects(decide(foodWorld(), merchantUser, { decision: "accept" }, "missing00000000000001"), e => e.code === "FOOD_ORDER_NOT_FOUND");
  await assert.rejects(decide(foodWorld(), merchantUser, { decision: "accept" }, "../x"), e => e.code === "INVALID_INPUT");
  const f = foodWorld(); await decide(f, merchantUser, { decision: "reject", reason: "closed today" });
  assert.equal(f.plain(`foodOrders/${FO}`).status, "rejected"); assert.equal(f.list_("orders").length, 0);
  await assert.rejects(decide(f, merchantUser, { decision: "accept" }), e => e.code === "FOOD_ORDER_NOT_PLACED");
  const cancelled = foodWorld(); cancelled.seed(`foodOrders/${FO}`, { ...cancelled.plain(`foodOrders/${FO}`), status: "cancelled" });
  await assert.rejects(decide(cancelled, merchantUser, { decision: "accept" }), e => e.code === "FOOD_ORDER_NOT_PLACED");
  const g = foodWorld(); await decide(g, merchantUser, { decision: "accept" }); assert.equal((await decide(g, merchantUser, { decision: "ready" })).body.status, "ready");
  const a = foodWorld(); assert.equal((await decide(a, admin, { decision: "accept" })).status, 201);
  assert.equal(parseFoodDecision({ decision: "reject", reason: "no stock" }).reason, "no stock");
});

test("food bridge: a customer cancelling while the merchant accepts never yields an accepted+cancelled order", async () => {
  const fake = foodWorld();
  const cancel = async () => { await new Promise(r => setImmediate(r)); fake.seed(`foodOrders/${FO}`, { ...fake.plain(`foodOrders/${FO}`), status: "cancelled" }); fake.lastWrite.set(`foodOrders/${FO}`, ++fake.seq); };
  const [acc] = await Promise.allSettled([decide(fake, merchantUser, { decision: "accept" }), cancel()]);
  const final = fake.plain(`foodOrders/${FO}`).status;
  assert.equal(final, "cancelled"); assert.equal(fake.list_("orders").length, 0, "no delivery order may exist for a cancelled food order");
  assert.equal(acc.status, "rejected");
});

// =============================================================================================== legacy delivery lifecycle
const rider1 = { riderUid: "rider-user-0001", status: "active", online: true, displayName: "Rider 1", phone: "+8801700000001", authUid: "rider-user-0001", approvalStatus: "APPROVED", active: true, isOnline: true, verification: { status: "approved" } };
function deliveryWorld(extra = {}) {
  const fake = new FakeFirestore().seed("riders/rider-user-0001", rider1).seed("riders/rider-user-0002", { ...rider1, riderUid: "rider-user-0002", authUid: "rider-user-0002", displayName: "Rider 2" })
    .seed("orders/CHV-ABC234", { tn: "CHV-ABC234", type: "book", status: "Order Received", merchantUid: null, createdAt: T0, vendor: "Rahim", phone: "01711111111", ownerUid: "cust-user-0001", stageTimes: { OLD: T0 } })
    .seed("tracking/CHV-ABC234", { status: "Order Received", updatedAt: T0 }).seed("config/riderSystem", { perDelivery: 40 });
  for (const [k, v] of Object.entries(extra)) fake.seed(k, v);
  return fake;
}
async function dispatched(fake, riderUid = "rider-user-0001") { return (await dispatchDelivery(env, admin, null, { trackingNumber: "CHV-ABC234", riderUid }, opts(fake))).delivery.deliveryId; }
const r1 = riderUser(1);

test("legacy lifecycle: accept -> going -> arrived -> pickup -> on the way -> complete keeps orders/tracking/statusHistory in step", async () => {
  const fake = deliveryWorld(); const id = await dispatched(fake);
  await decideDelivery(env, r1, id, { decision: "accept" }, opts(fake));
  assert.equal(fake.plain("orders/CHV-ABC234").riderStage, "ACCEPTED");
  await reportDeliveryStage(env, r1, id, { stage: "going_to_pickup" }, opts(fake)); await reportDeliveryStage(env, r1, id, { stage: "arrived_pickup" }, opts(fake));
  assert.equal(fake.plain("orders/CHV-ABC234").riderStage, "ARRIVED_PICKUP"); assert.equal(fake.plain("orders/CHV-ABC234").status, "Order Received");
  assert.equal((await confirmPickup(env, r1, id, opts(fake))).status, "picked_up");
  assert.equal(fake.plain("orders/CHV-ABC234").status, "Picked Up"); assert.equal(fake.plain("tracking/CHV-ABC234").status, "Picked Up"); assert.ok(fake.plain("tracking/CHV-ABC234").times["Picked Up"]);
  await reportDeliveryStage(env, r1, id, { stage: "going_to_customer" }, opts(fake));
  assert.equal(fake.plain("tracking/CHV-ABC234").status, "On the Way");
  const done = await confirmDelivery(env, r1, id, {}, opts(fake));
  assert.equal(done.status, "delivered");
  const o = fake.plain("orders/CHV-ABC234");
  assert.equal(o.status, "Delivered"); assert.equal(o.riderStage, "DELIVERED"); assert.equal(o.riderFee, 40);
  assert.equal(fake.plain("tracking/CHV-ABC234").status, "Delivered"); assert.ok(fake.plain("tracking/CHV-ABC234").times["On the Way"], "earlier times kept");
  assert.equal(fake.raw("orders/CHV-ABC234").stageTimes.mapValue.fields.OLD.timestampValue, T0.toISOString(), "pre-existing stageTimes entry must remain a Timestamp");
  for (const s of ["ASSIGNED", "ACCEPTED", "GOING_TO_PICKUP", "ARRIVED_PICKUP", "PICKED_UP", "GOING_TO_CUSTOMER", "DELIVERED"]) assert.ok(fake.raw("orders/CHV-ABC234").stageTimes.mapValue.fields[s] || s === "ASSIGNED", s);
  assert.equal(fake.list_("orders/CHV-ABC234/statusHistory").length, 7);
  assert.equal(fake.exists("riderActiveAssignments/rider-user-0001"), false); assert.equal(fake.plain("orderDeliveryLocks/legacy_CHV-ABC234").status, "delivered");
  assert.equal(fake.plain(`deliveries/${id}`).dropoff.proofMode, "legacy_none");
  await assert.rejects(dispatchDelivery(env, admin, null, { trackingNumber: "CHV-ABC234", riderUid: "rider-user-0002" }, opts(fake)), e => e.code === "ORDER_NOT_READY_FOR_DISPATCH");
});

test("legacy lifecycle: stage order is enforced server-side", async () => {
  const fake = deliveryWorld(); const id = await dispatched(fake);
  await assert.rejects(reportDeliveryStage(env, r1, id, { stage: "going_to_pickup" }, opts(fake)), e => e.code === "INVALID_DELIVERY_STAGE", "cannot progress before accepting");
  await decideDelivery(env, r1, id, { decision: "accept" }, opts(fake));
  await assert.rejects(reportDeliveryStage(env, r1, id, { stage: "arrived_pickup" }, opts(fake)), e => e.code === "INVALID_DELIVERY_STAGE", "cannot skip going_to_pickup");
  await assert.rejects(reportDeliveryStage(env, r1, id, { stage: "going_to_customer" }, opts(fake)), e => e.code === "INVALID_DELIVERY_STAGE");
  await assert.rejects(reportDeliveryStage(env, r1, id, { stage: "delivered" }, opts(fake)), e => e.code === "INVALID_DELIVERY_STAGE");
  await assert.rejects(reportDeliveryStage(env, r1, id, { stage: "going_to_pickup", extra: 1 }, opts(fake)), e => e.code === "FIELD_NOT_ALLOWED");
  await assert.rejects(confirmDelivery(env, r1, id, {}, opts(fake)), e => e.code === "INVALID_DELIVERY_STATE", "cannot complete before pickup");
});

test("security: a rider cannot decide/stage/pickup/complete another rider's delivery", async () => {
  const fake = deliveryWorld(); const id = await dispatched(fake); const r2 = riderUser(2);
  await assert.rejects(decideDelivery(env, r2, id, { decision: "accept" }, opts(fake)), e => e.code === "DELIVERY_SCOPE_DENIED");
  await assert.rejects(reportDeliveryStage(env, r2, id, { stage: "going_to_pickup" }, opts(fake)), e => e.code === "DELIVERY_SCOPE_DENIED");
  await assert.rejects(confirmPickup(env, r2, id, opts(fake)), e => e.code === "DELIVERY_SCOPE_DENIED");
  await assert.rejects(confirmDelivery(env, r2, id, {}, opts(fake)), e => e.code === "DELIVERY_SCOPE_DENIED");
  await assert.rejects(decideDelivery(env, admin, id, { decision: "accept" }, opts(fake)), e => e.code === "DELIVERY_SCOPE_DENIED", "even an admin cannot act as the rider");
  assert.equal(fake.plain(`deliveries/${id}`).status, "offered"); assert.equal(fake.plain("orders/CHV-ABC234").riderStage, "ASSIGNED");
});

test("security: only an administrator can dispatch a legacy order; customers/merchants cannot", async () => {
  const fake = deliveryWorld();
  for (const u of [customerUser, merchantUser, r1, { uid: "ops-user-00001", role: "operations", permissions: [] }]) await assert.rejects(dispatchDelivery(env, u, null, { trackingNumber: "CHV-ABC234", riderUid: "rider-user-0001" }, opts(fake)), e => e.code === "DELIVERY_SCOPE_DENIED", u.role);
  assert.equal(fake.list_("deliveries").length, 0);
});

test("dispatch input validation: target XOR, tracking number shape, unknown fields, unknown order", async () => {
  const fake = deliveryWorld();
  const d = (mo, body) => dispatchDelivery(env, admin, mo, body, opts(fake));
  await assert.rejects(d(null, { riderUid: "rider-user-0001" }), e => e.code === "DISPATCH_TARGET_REQUIRED");
  await assert.rejects(d("mo-000001", { riderUid: "rider-user-0001", trackingNumber: "CHV-ABC234" }), e => e.code === "DISPATCH_TARGET_REQUIRED");
  await assert.rejects(d(null, { riderUid: "rider-user-0001", trackingNumber: "nope" }), e => e.code === "INVALID_TRACKING_NUMBER");
  await assert.rejects(d(null, { riderUid: "rider-user-0001", trackingNumber: "CHV-ABC234", status: "x" }), e => e.code === "FIELD_NOT_ALLOWED");
  await assert.rejects(d(null, { riderUid: "rider-user-0001", trackingNumber: "CHV-ZZZ999" }), e => e.code === "LEGACY_ORDER_NOT_FOUND");
  await assert.rejects(d(null, { trackingNumber: "CHV-ABC234" }), e => e.code === "INVALID_INPUT");
});

test("reject: legacy order shows REJECTED, rider is freed, another rider can then be assigned", async () => {
  const fake = deliveryWorld(); const id = await dispatched(fake);
  await decideDelivery(env, r1, id, { decision: "reject", reason: "too far" }, opts(fake));
  assert.equal(fake.plain("orders/CHV-ABC234").riderStage, "REJECTED"); assert.equal(fake.exists("riderActiveAssignments/rider-user-0001"), false);
  const id2 = await dispatched(fake, "rider-user-0002"); assert.notEqual(id2, id); assert.equal(fake.plain("orders/CHV-ABC234").riderId, "rider-user-0002"); assert.equal(fake.plain("orders/CHV-ABC234").riderStage, "ASSIGNED");
});

test("late response to an expired offer closes it as expired and frees the rider", async () => {
  const fake = deliveryWorld(); const id = await dispatched(fake);
  fake.seed(`deliveries/${id}`, { ...fake.plain(`deliveries/${id}`), assignment: { offeredAt: T0, expiresAt: new Date(Date.now() - 1000), respondedAt: null } });
  assert.equal((await decideDelivery(env, r1, id, { decision: "accept" }, opts(fake))).status, "expired");
  assert.equal(fake.plain(`deliveries/${id}`).status, "expired"); assert.equal(fake.exists("riderActiveAssignments/rider-user-0001"), false);
});

test("legacy order cancelled by the merchant after dispatch: rider action returns 409, delivery cancelled, locks freed", async () => {
  const fake = deliveryWorld(); const id = await dispatched(fake);
  fake.seed("orders/CHV-ABC234", { ...fake.plain("orders/CHV-ABC234"), status: "Cancelled", riderId: "rider-user-0001" });
  const res = await decideDelivery(env, r1, id, { decision: "accept" }, opts(fake));
  assert.equal(res.status, 409); assert.equal(res.body.error.code, "ORDER_CANCELLED");
  assert.equal(fake.plain(`deliveries/${id}`).status, "cancelled"); assert.equal(fake.exists("riderActiveAssignments/rider-user-0001"), false);
  assert.notEqual(fake.plain("orders/CHV-ABC234").riderStage, "ACCEPTED", "a cancelled order is never advanced");
});

test("legacy order re-assigned by an admin to someone else: the first rider's actions are refused", async () => {
  const fake = deliveryWorld(); const id = await dispatched(fake);
  fake.seed("orders/CHV-ABC234", { ...fake.plain("orders/CHV-ABC234"), riderId: "rider-user-0002" });
  const res = await decideDelivery(env, r1, id, { decision: "accept" }, opts(fake)); assert.equal(res.body.error.code, "ORDER_REASSIGNED");
});

test("completion proof: legacy default optional; LEGACY_DELIVERY_PROOF=required enforces it; Phase 9 deliveries always require it", async () => {
  const strict = deliveryWorld(); const id = await dispatched(strict);
  await decideDelivery(env, r1, id, { decision: "accept" }, opts(strict)); await confirmPickup(env, r1, id, opts(strict));
  await assert.rejects(confirmDelivery({ LEGACY_DELIVERY_PROOF: "required" }, r1, id, {}, opts(strict)), e => e.code === "INVALID_INPUT");
  const proofObj = (_env, path) => ({ name: path, size: "2048", contentType: "image/jpeg", metadata: { ownerUid: r1.uid, deliveryId: id } });
  await assert.rejects(confirmDelivery(env, r1, id, { recipientName: "Karim", proofStoragePath: "evil/x.jpg" }, opts(strict)), e => e.code === "INVALID_PROOF_PATH");
  const ok = await confirmDelivery({ LEGACY_DELIVERY_PROOF: "required" }, r1, id, { recipientName: "Karim", proofStoragePath: `delivery-proof/${id}/p.jpg` }, { ...opts(strict), getStorageObject: proofObj });
  assert.equal(ok.status, "delivered"); assert.equal(strict.plain(`deliveries/${id}`).dropoff.proofMode, "storage_proof");

  const unified = new FakeFirestore().seed("deliveries/delivery-uni001", { deliveryId: "delivery-uni001", source: "merchant_order", orderKey: "mo_x", orderId: "order-000001", riderUid: r1.uid, status: "picked_up", stage: "picked_up", assignment: {} })
    .seed("riderActiveAssignments/rider-user-0001", { deliveryId: "delivery-uni001", riderUid: r1.uid });
  await assert.rejects(confirmDelivery(env, r1, "delivery-uni001", {}, opts(unified)), e => e.code === "INVALID_INPUT");
  assert.equal(unified.list_("orders").length, 0, "a Phase 9 delivery must never touch legacy orders");
});

test("manual Admin assignment reuses the queued automatic delivery and cancels its pending job", async () => {
  const fake = deliveryWorld()
    .seed("deliveries/auto_CHV-ABC234", { deliveryId: "auto_CHV-ABC234", source: "legacy_order", orderKey: "legacy_CHV-ABC234", orderId: "CHV-ABC234", trackingNumber: "CHV-ABC234", status: "queued", stage: "queued", createdAt: T0 })
    .seed("dispatchJobs/auto_CHV-ABC234", { deliveryId: "auto_CHV-ABC234", state: "needs_candidate", reason: "initial_dispatch" });
  const result = await dispatchDelivery(env, admin, null, { trackingNumber: "CHV-ABC234", riderUid: "rider-user-0001" }, opts(fake));
  assert.equal(result.delivery.deliveryId, "auto_CHV-ABC234");
  assert.equal(fake.plain("deliveries/auto_CHV-ABC234").status, "offered");
  assert.equal(fake.plain("dispatchJobs/auto_CHV-ABC234").state, "manual_assigned");
  assert.equal(fake.list_("deliveries").length, 1, "manual override must not create a duplicate delivery");
});

test("Phase 9 merchant-order dispatch is unchanged: owner dispatches, no legacy collections are written", async () => {
  const fake = deliveryWorld().seed("merchantOrders/mo-000001", { merchantOrderId: "mo-000001", orderId: "order-000001", merchantId: "merchant-000001", branchId: "branch-000001", customerUid: "cust-user-0001", status: "accepted" })
    .seed("merchants/merchant-000001", { merchantId: "merchant-000001", ownerUid: "merchant-owner-0001", status: "active", schemaVersion: 1 });
  const res = await dispatchDelivery(env, { uid: "merchant-owner-0001", role: "merchant" }, "mo-000001", { riderUid: "rider-user-0001" }, opts(fake));
  assert.equal(res.delivery.source, "merchant_order"); assert.equal(fake.plain("orders/CHV-ABC234").riderId, undefined);
  assert.equal(fake.list_("orders/CHV-ABC234/statusHistory").length, 0);
  await assert.rejects(dispatchDelivery(env, customerUser, "mo-000001", { riderUid: "rider-user-0002" }, opts(fake)), e => e.code === "DELIVERY_SCOPE_DENIED");
});

// =============================================================================================== rider identity
const regBody = { displayName: "Rafi", phone: "01712345678", cityId: "city-000001", vehicleType: "motorcycle" };
const R = uid => ({ uid, role: "customer", email: null, permissions: [] });

test("rider identity: registration writes canonical fields plus the legacy mirror the Rider App reads", async () => {
  const fake = new FakeFirestore(); const res = await registerRider(env, R("rider-new-0001"), regBody, opts(fake));
  assert.equal(res.status, 201); assert.equal(res.body.rider.status, "pending_verification");
  const r = fake.plain("riders/rider-new-0001");
  assert.equal(r.approvalStatus, "PENDING"); assert.equal(r.name, "Rafi"); assert.equal(r.authUid, "rider-new-0001"); assert.equal(r.isOnline, false); assert.equal(r.schemaVersion, 1);
  assert.ok(fake.raw("riders/rider-new-0001").createdAt.timestampValue);
});

test("rider identity: a suspended rider cannot reset the block by re-registering; a rejected rider can, and createdAt keeps its type", async () => {
  const fake = new FakeFirestore().seed("riders/rider-sus-0001", { schemaVersion: 1, status: "suspended", approvalStatus: "BLOCKED", createdAt: T0 }).seed("riders/rider-rej-0001", { schemaVersion: 1, status: "rejected", createdAt: T0 })
    .seed("riders/rider-leg-0001", { name: "L", approvalStatus: "BLOCKED", authUid: "rider-leg-0001" });
  await assert.rejects(registerRider(env, R("rider-sus-0001"), regBody, opts(fake)), e => e.code === "RIDER_ALREADY_REGISTERED");
  await assert.rejects(registerRider(env, R("rider-leg-0001"), regBody, opts(fake)), e => e.code === "RIDER_ALREADY_REGISTERED", "legacy BLOCKED is also a block");
  await registerRider(env, R("rider-rej-0001"), regBody, opts(fake));
  assert.equal(fake.plain("riders/rider-rej-0001").status, "pending_verification");
  assert.equal(fake.raw("riders/rider-rej-0001").createdAt.timestampValue, T0.toISOString());
});

test("rider identity: an approved LEGACY rider goes online and is upgraded in place without touching legacy fields", async () => {
  const fake = new FakeFirestore().seed("riders/rider-user-0001", { name: "Old Rider", phone: "01700000001", approvalStatus: "APPROVED", active: true, isOnline: false, authUid: "rider-user-0001", vehicleType: "Cycle", city: "Chattogram", privacyAccepted: true, photo: "p", createdAt: T0 });
  assert.equal((await setRiderAvailability(env, r1, true, opts(fake))).online, true);
  const r = fake.plain("riders/rider-user-0001");
  assert.equal(r.schemaVersion, 1); assert.equal(r.status, "active"); assert.equal(r.online, true); assert.equal(r.isOnline, true); assert.equal(r.approvalStatus, "APPROVED"); assert.equal(r.name, "Old Rider"); assert.equal(r.vehicleType, "bicycle"); assert.equal(r.legacyVehicleType, "Cycle");
  assert.equal(fake.raw("riders/rider-user-0001").createdAt.timestampValue, T0.toISOString()); assert.equal(fake.plain("riderPresence/rider-user-0001").online, true);
});

test("rider identity: legacy pending/blocked/no-login riders cannot go online or be dispatched", async () => {
  const fake = deliveryWorld().seed("riders/rider-pen-0001", { name: "P", approvalStatus: "PENDING", authUid: "rider-pen-0001" }).seed("riders/rider-blk-0001", { name: "B", approvalStatus: "BLOCKED", active: true, authUid: "rider-blk-0001" })
    .seed("riders/legacy-nologin-01", { name: "NoLogin", phone: "01700000009", active: true });
  await assert.rejects(setRiderAvailability(env, R("rider-pen-0001"), true, opts(fake)), e => e.code === "RIDER_NOT_APPROVED");
  await assert.rejects(setRiderAvailability(env, R("rider-blk-0001"), true, opts(fake)), e => e.code === "RIDER_NOT_APPROVED");
  for (const id of ["rider-pen-0001", "rider-blk-0001", "legacy-nologin-01"]) await assert.rejects(dispatchDelivery(env, admin, null, { trackingNumber: "CHV-ABC234", riderUid: id }, opts(fake)), e => e.code === "RIDER_UNAVAILABLE", id);
});

test("rider identity: canonical rider whose legacy mirror says BLOCKED is treated as suspended (fail closed)", async () => {
  const fake = deliveryWorld(); fake.seed("riders/rider-user-0001", { ...rider1, approvalStatus: "BLOCKED" });
  await assert.rejects(dispatchDelivery(env, admin, null, { trackingNumber: "CHV-ABC234", riderUid: "rider-user-0001" }, opts(fake)), e => e.code === "RIDER_UNAVAILABLE");
  await assert.rejects(updateRiderLocation(env, r1, { latitude: 22.3, longitude: 91.8 }, opts(fake)), e => e.code === "RIDER_NOT_ACTIVE");
});

const legacyPending = (extra = {}) => ({ name: "New Rider", phone: "01700000005", approvalStatus: "PENDING", active: true, isOnline: false, authUid: "rider-user-0005", privacyAccepted: true, photo: "data:img", vehicleType: "Bike", createdAt: T0, ...extra });
test("KYC review: legacy self-signup with evidence is approved server-side with riderCode and legacy mirror", async () => {
  const fake = new FakeFirestore().seed("riders/rider-user-0005", legacyPending()).seed("riders/rider-user-0005/docs/nidFront", { data: "img", createdAt: T0 });
  const res = await reviewRiderKyc(env, admin, "rider-user-0005", { decision: "approve" }, opts(fake));
  assert.equal(res.status, "active"); const r = fake.plain("riders/rider-user-0005");
  assert.equal(r.status, "active"); assert.equal(r.approvalStatus, "APPROVED"); assert.equal(r.active, true); assert.equal(r.riderCode, "10001"); assert.equal(fake.plain("config/riderCounter").next, 10002); assert.equal(r.verification.source, "legacy_kyc_review");
  assert.equal(L.normalizeRider(r, "rider-user-0005").status, "active");
});

test("KYC review: approval is refused without evidence, for non-admins, and for already-decided riders", async () => {
  const noDocs = new FakeFirestore().seed("riders/rider-user-0005", legacyPending());
  await assert.rejects(reviewRiderKyc(env, admin, "rider-user-0005", { decision: "approve" }, opts(noDocs)), e => e.code === "KYC_NOT_SUBMITTED");
  assert.equal(noDocs.plain("riders/rider-user-0005").approvalStatus, "PENDING");
  await assert.rejects(reviewRiderKyc(env, { uid: "x-user-000001", role: "operations" }, "rider-user-0005", { decision: "approve" }, opts(noDocs)), e => e.status === 403);
  await assert.rejects(reviewRiderKyc(env, r1, "rider-user-0005", { decision: "approve" }, opts(noDocs)), e => e.status === 403);
  const canonNone = new FakeFirestore().seed("riders/rider-user-0006", { schemaVersion: 1, status: "pending_verification", verification: { status: "not_submitted" } });
  await assert.rejects(reviewRiderKyc(env, admin, "rider-user-0006", { decision: "approve" }, opts(canonNone)), e => e.code === "KYC_NOT_SUBMITTED", "an admin cannot approve a rider who never submitted KYC");
  const active = new FakeFirestore().seed("riders/rider-user-0001", rider1);
  await assert.rejects(reviewRiderKyc(env, admin, "rider-user-0001", { decision: "approve" }, opts(active)), e => e.code === "KYC_NOT_SUBMITTED");
  await assert.rejects(reviewRiderKyc(env, admin, "rider-user-0005", { decision: "reject" }, opts(noDocs)), e => e.code === "REJECTION_REASON_REQUIRED");
  await reviewRiderKyc(env, admin, "rider-user-0005", { decision: "reject", reason: "blurry NID" }, opts(noDocs));
  assert.equal(noDocs.plain("riders/rider-user-0005").approvalStatus, "REJECTED");
});

test("KYC review: canonical submitted rider approved with mirror; existing riderCode is kept", async () => {
  const fake = new FakeFirestore().seed("riders/rider-user-0007", { schemaVersion: 1, riderUid: "rider-user-0007", status: "verification_submitted", approvalStatus: "PENDING", riderCode: "10050", verification: { status: "submitted", documents: [] } });
  await reviewRiderKyc(env, admin, "rider-user-0007", { decision: "approve" }, opts(fake));
  const r = fake.plain("riders/rider-user-0007"); assert.equal(r.approvalStatus, "APPROVED"); assert.equal(r.riderCode, "10050"); assert.equal(fake.exists("config/riderCounter"), false);
});

test("location: mirrored to riders/{uid}.lat/lng at the legacy cadence only", async () => {
  const fake = new FakeFirestore().seed("riders/rider-user-0001", { ...rider1 });
  await updateRiderLocation(env, r1, { latitude: 22.35, longitude: 91.78 }, opts(fake));
  assert.equal(fake.plain("riders/rider-user-0001").lat, 22.35); assert.ok(fake.raw("riders/rider-user-0001").lastLocationUpdate.timestampValue);
  fake.seed("riderPresence/rider-user-0001", { ...fake.plain("riderPresence/rider-user-0001"), locationUpdatedAt: new Date(Date.now() - 5000) });
  await updateRiderLocation(env, r1, { latitude: 22.99, longitude: 91.99 }, opts(fake));
  assert.equal(fake.plain("riders/rider-user-0001").lat, 22.35, "second update within 20 s is not mirrored"); assert.equal(fake.plain("riderPresence/rider-user-0001").location.latitude, 22.99);
  await assert.rejects(updateRiderLocation(env, r1, { latitude: 22.9, longitude: 91.9 }, opts(fake)), e => e.code === "LOCATION_RATE_LIMITED");
});

test("GET /riders/me service: normalised profile for canonical and legacy riders; 404 for none; no PII", async () => {
  const fake = new FakeFirestore().seed("riders/rider-user-0001", rider1).seed("riders/rider-user-0005", legacyPending());
  const a = await getRiderProfile(env, r1, opts(fake)); assert.equal(a.rider.status, "active"); assert.equal(a.rider.source, "canonical");
  const b = await getRiderProfile(env, R("rider-user-0005"), opts(fake)); assert.equal(b.rider.status, "pending_verification"); assert.equal(b.rider.source, "legacy"); assert.equal(b.rider.loginLinked, true);
  for (const k of ["phone", "name", "photo", "docNumber"]) assert.equal(k in a.rider || k in b.rider, false, k);
  await assert.rejects(getRiderProfile(env, R("nobody-0000001"), opts(fake)), e => e.code === "RIDER_NOT_FOUND");
  await assert.rejects(getRiderProfile(env, {}, opts(fake)), e => e.status === 401);
});

// =============================================================================================== tracking
async function trackingWorld() {
  const fake = deliveryWorld().seed("foodOrders/foodOrder00000000009", { customerUid: "cust-food-00001" })
    .seed("orders/CHV-FDK234", { tn: "CHV-FDK234", type: "food", status: "Order Received", merchantUid: "merch-user-0001", foodOrderId: "foodOrder00000000009", customerPhone: "01822222222", createdAt: T0 })
    .seed("orders/CHV-OLD567", { tn: "CHV-OLD567", type: "book", status: "Order Received", merchantUid: null, phone: "01711111111", createdAt: T0 });
  const id = await dispatched(fake); await decideDelivery(env, r1, id, { decision: "accept" }, opts(fake));
  fake.seed("riderPresence/rider-user-0001", { riderUid: "rider-user-0001", online: true, location: { latitude: 22.3, longitude: 91.8 }, locationUpdatedAt: new Date() });
  return fake;
}
const track = (fake, user, id = "CHV-ABC234") => getCustomerTracking(env, user, id, opts(fake));

test("legacy tracking: owner sees status, times and live location (status mirrors tracking/{tn})", async () => {
  const fake = await trackingWorld(); const t = await track(fake, customerUser);
  assert.equal(t.kind, "legacy_order"); assert.equal(t.access, "owner"); assert.equal(t.status, "Order Received"); assert.equal(t.deliveries.length, 1);
  assert.equal(t.deliveries[0].location.latitude, 22.3); assert.equal(t.deliveries[0].stage, "accepted");
  assert.equal("riderUid" in t.deliveries[0], false); assert.equal(JSON.stringify(t).includes("01700000001"), false, "rider identity/phone never exposed");
});

test("legacy tracking: merchant and admin allowed; food-order customer allowed via foodOrderId; strangers get 404 (no existence oracle)", async () => {
  const fake = await trackingWorld();
  assert.equal((await track(fake, merchantUser, "CHV-FDK234")).access, "merchant"); assert.equal((await track(fake, admin)).access, "admin");
  assert.equal((await track(fake, { uid: "cust-food-00001", email: "x@y.z" }, "CHV-FDK234")).access, "owner");
  const stranger = { uid: "stranger-00001", email: "01999999999@cholvo.app" };
  await assert.rejects(track(fake, stranger), e => e.status === 404 && e.code === "ORDER_NOT_FOUND");
  await assert.rejects(track(fake, stranger, "CHV-ZZZ999"), e => e.status === 404, "unknown tn looks identical to a forbidden one");
  await assert.rejects(track(fake, r1), e => e.status === 404, "a rider uses rider endpoints, not customer tracking");
});

test("legacy tracking: pre-Phase-11 order (no ownerUid) falls back to phone match — status only, NEVER live location", async () => {
  const fake = await trackingWorld();
  fake.seed("orders/CHV-ABC234", { ...fake.plain("orders/CHV-ABC234"), ownerUid: null });
  const t = await track(fake, customerUser);
  assert.equal(t.access, "phone_match"); assert.equal(t.deliveries[0].location, null); assert.equal(t.status, "Order Received");
  assert.equal((await track(fake, { uid: "squatter-0001", email: "01711111111@rider.cholvo.app" }).catch(e => e.status)), 404, "a rider-domain login cannot claim a customer phone");
});

test("legacy tracking: stale rider location (>120 s) is withheld", async () => {
  const fake = await trackingWorld(); fake.seed("riderPresence/rider-user-0001", { online: true, location: { latitude: 1, longitude: 1 }, locationUpdatedAt: new Date(Date.now() - 200000) });
  assert.equal((await track(fake, customerUser)).deliveries[0].location, null);
});

test("Phase 9 tracking path is unchanged: owner allowed, other customer gets 403", async () => {
  const fake = new FakeFirestore().seed("orders/0123456789abcdef0123456789abcdef", { orderId: "0123456789abcdef0123456789abcdef", customerUid: "cust-user-0001", schemaVersion: 1 });
  const t = await getCustomerTracking(env, customerUser, "0123456789abcdef0123456789abcdef", opts(fake)); assert.equal(t.kind, "order");
  await assert.rejects(getCustomerTracking(env, { uid: "other-cust-0001" }, "0123456789abcdef0123456789abcdef", opts(fake)), e => e.status === 403);
});
