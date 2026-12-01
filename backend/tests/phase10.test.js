import test from "node:test";
import assert from "node:assert/strict";
import { parseLocation, parseRiderRegistration, parseKyc, parseDeliveryDecision, parseDeliveryCompletion } from "../functions/_shared/logistics/validation.js";
import { registerRider, submitRiderKyc, reviewRiderKyc, setRiderAvailability, updateRiderLocation, dispatchDelivery, decideDelivery, confirmPickup, confirmDelivery, getCustomerTracking } from "../functions/_shared/logistics/service.js";

function harness(seed = {}) {
  const docs = new Map(Object.entries(seed)); const writes = [];
  const tx = { hasWritten: false,
    async get(path) { if (this.hasWritten) throw new Error(`read after write: ${path}`); return docs.has(path) ? structuredClone(docs.get(path)) : null; },
    create(path, data) { assert.equal(docs.has(path), false, `duplicate ${path}`); this.hasWritten = true; docs.set(path, structuredClone(data)); writes.push(["create", path]); },
    set(path, data) { this.hasWritten = true; docs.set(path, structuredClone(data)); writes.push(["set", path]); },
    update(path, patch) { assert.equal(docs.has(path), true, `missing ${path}`); this.hasWritten = true; docs.set(path, { ...docs.get(path), ...structuredClone(patch) }); writes.push(["update", path]); },
    delete(path) { this.hasWritten = true; docs.delete(path); writes.push(["delete", path]); }
  };
  return { docs, writes, runTransaction: async (_env, cb) => { tx.hasWritten = false; return cb(tx); }, getDocument: async p => docs.has(p) ? structuredClone(docs.get(p)) : null, listCollection: async p => [...docs.entries()].filter(([k]) => k.startsWith(`${p}/`)).map(([,v]) => structuredClone(v)), getStorageObject: async (_env, path) => ({ name: path, size: "2048", contentType: "image/jpeg", metadata: { ownerUid: path.startsWith("rider-kyc/") ? path.split("/")[1] : "rider-user-0001", ...(path.startsWith("delivery-proof/") ? { deliveryId: path.split("/")[1] } : {}) } }) };
}
const rider = { uid: "rider-user-0001", role: "rider", permissions: [] };
const admin = { uid: "admin-user-0001", role: "admin", permissions: [] };
const customer = { uid: "customer-user-0001", role: "customer", permissions: [] };
const registration = { displayName: "Rider One", phone: "+8801700000000", cityId: "city-000001", vehicleType: "motorcycle", vehicleNumber: "CTG-1234", profile: { firstName: "Rider", lastName: "One", city: "Chattogram", nomineeName: "Nominee" } };
const seedActive = { "riders/rider-user-0001": { riderUid: rider.uid, status: "active", online: true, verification: { status: "approved" } } };

test("rider registration and KYC enforce allowlists and private storage paths", async () => {
  assert.equal(parseRiderRegistration(registration).vehicleType, "motorcycle");
  const full = parseRiderRegistration({ ...registration, profile: { firstName: "Rider", lastName: "One", city: "Chattogram", nomineeName: "Nominee" } });
  assert.equal(full.profile.city, "Chattogram");
  assert.throws(() => parseRiderRegistration({ ...registration, profile: { role: "admin" } }), e => e.code === "FIELD_NOT_ALLOWED");
  assert.throws(() => parseRiderRegistration({ ...registration, status: "active" }), e => e.code === "FIELD_NOT_ALLOWED");
  assert.throws(() => parseKyc({ documents: [{ type: "national_id", storagePath: "public/nid.jpg" }] }, rider.uid), e => e.code === "INVALID_STORAGE_PATH");
  const h = harness(); const result = await registerRider({}, rider, registration, h);
  assert.equal(result.rider.status, "pending_verification");
  assert.equal(h.docs.get(`riders/${rider.uid}`).firstName, "Rider");
  assert.equal(h.docs.get(`riders/${rider.uid}`).city, "Chattogram");
  const kyc = await submitRiderKyc({}, rider, { documents: [{ type: "national_id", storagePath: `rider-kyc/${rider.uid}/nid.jpg` }] }, h);
  assert.equal(kyc.status, "verification_submitted");
});

test("only admin can approve submitted rider KYC", async () => {
  const h = harness({ "riders/rider-user-0001": { riderUid: rider.uid, status: "verification_submitted", online: false, verification: { status: "submitted", documents: [] } } });
  await assert.rejects(reviewRiderKyc({}, rider, rider.uid, { decision: "approve" }, h), e => e.status === 403);
  const result = await reviewRiderKyc({}, admin, rider.uid, { decision: "approve" }, h);
  assert.equal(result.status, "active");
});

test("unapproved rider cannot go online; approved rider can toggle presence", async () => {
  const h = harness({ "riders/rider-user-0001": { riderUid: rider.uid, status: "pending_verification", online: false } });
  await assert.rejects(setRiderAvailability({}, rider, true, h), e => e.code === "RIDER_NOT_APPROVED");
  h.docs.set("riders/rider-user-0001", { riderUid: rider.uid, status: "active", online: false });
  assert.equal((await setRiderAvailability({}, rider, true, h)).online, true);
  assert.equal(h.docs.get(`riderPresence/${rider.uid}`).online, true);
});

test("location requires approved online rider and validates coordinates", async () => {
  assert.throws(() => parseLocation({ latitude: 91, longitude: 0 }), e => e.code === "INVALID_COORDINATES");
  const h = harness(seedActive);
  assert.equal((await updateRiderLocation({}, rider, { latitude: 22.3569, longitude: 91.7832, accuracyMeters: 8 }, h)).accepted, true);
  assert.equal(h.docs.get(`riderPresence/${rider.uid}`).location.latitude, 22.3569);
  h.docs.set("riders/rider-user-0001", { ...seedActive["riders/rider-user-0001"], online: false });
  await assert.rejects(updateRiderLocation({}, rider, { latitude: 22, longitude: 91 }, h), e => e.code === "RIDER_OFFLINE");
});

const dispatchSeed = {
  "merchantOrders/mo-000001": { merchantOrderId: "mo-000001", orderId: "order-000001", merchantId: "merchant-000001", branchId: "branch-000001", customerUid: customer.uid, status: "accepted" },
  "merchants/merchant-000001": { merchantId: "merchant-000001", ownerUid: "merchant-owner-0001", status: "active" },
  "riders/rider-user-0001": { riderUid: rider.uid, status: "active", online: true },
};

test("dispatch requires merchant scope, accepted order and available rider", async () => {
  const h = harness(dispatchSeed);
  await assert.rejects(dispatchDelivery({}, customer, "mo-000001", { riderUid: rider.uid }, h), e => e.status === 403);
  const owner = { uid: "merchant-owner-0001", role: "merchant", permissions: [] };
  const result = await dispatchDelivery({}, owner, "mo-000001", { riderUid: rider.uid }, h);
  assert.equal(result.delivery.status, "offered");
  assert.equal(h.docs.get(`riderActiveAssignments/${rider.uid}`).deliveryId, result.delivery.deliveryId);
  await assert.rejects(dispatchDelivery({}, owner, "mo-000001", { riderUid: rider.uid }, h), e => e.code === "RIDER_BUSY");
});

test("rider can accept, confirm pickup and complete with private proof path", async () => {
  const deliveryId = "delivery-000001";
  const h = harness({ [`deliveries/${deliveryId}`]: { deliveryId, orderId: "order-000001", riderUid: rider.uid, status: "offered", assignment: {} }, [`riderActiveAssignments/${rider.uid}`]: { riderUid: rider.uid, deliveryId, status: "offered" } });
  assert.equal(parseDeliveryDecision({ decision: "accept" }).decision, "accept");
  await decideDelivery({}, rider, deliveryId, { decision: "accept" }, h);
  assert.equal((await confirmPickup({}, rider, deliveryId, h)).status, "picked_up");
  await assert.rejects(confirmDelivery({}, rider, deliveryId, { recipientName: "Customer", proofStoragePath: "public/proof.jpg" }, h), e => e.code === "INVALID_PROOF_PATH");
  const result = await confirmDelivery({}, rider, deliveryId, { recipientName: "Customer", proofStoragePath: `delivery-proof/${deliveryId}/photo.jpg` }, h);
  assert.equal(result.status, "delivered");
  assert.equal(h.docs.has(`riderActiveAssignments/${rider.uid}`), false);
});

test("rider cannot act on another rider's assignment", async () => {
  const h = harness({ "deliveries/delivery-000001": { deliveryId: "delivery-000001", riderUid: "another-rider-0001", status: "offered" } });
  await assert.rejects(decideDelivery({}, rider, "delivery-000001", { decision: "accept" }, h), e => e.status === 403);
});

test("customer tracking is order-scoped and does not expose rider identity", async () => {
  const orderId = "order-000001"; const deliveryId = "delivery-000001";
  const h = harness({ [`orders/${orderId}`]: { orderId, customerUid: customer.uid }, [`deliveries/${deliveryId}`]: { deliveryId, orderId, riderUid: rider.uid, status: "picked_up", updatedAt: new Date().toISOString() }, [`riderPresence/${rider.uid}`]: { online: true, location: { latitude: 22.35, longitude: 91.78 }, locationUpdatedAt: new Date().toISOString() } });
  const result = await getCustomerTracking({}, customer, orderId, h);
  assert.equal(result.deliveries[0].location.latitude, 22.35);
  assert.equal(Object.hasOwn(result.deliveries[0], "riderUid"), false);
  await assert.rejects(getCustomerTracking({}, { uid: "other-customer-0001", role: "customer" }, orderId, h), e => e.status === 403);
});

test("GPS endpoint enforces a minimum three-second update interval", async () => {
  const h = harness({ ...seedActive, [`riderPresence/${rider.uid}`]: { online: true, locationUpdatedAt: new Date().toISOString(), location: { latitude: 22, longitude: 91 } } });
  await assert.rejects(updateRiderLocation({}, rider, { latitude: 22.1, longitude: 91.1 }, h), e => e.status === 429 && e.code === "LOCATION_RATE_LIMITED");
});

test("expired rider offer is closed and releases the active assignment lock", async () => {
  const deliveryId = "delivery-expired-001";
  const h = harness({
    [`deliveries/${deliveryId}`]: { deliveryId, riderUid: rider.uid, status: "offered", assignment: { offeredAt: new Date(Date.now() - 200000).toISOString(), expiresAt: new Date(Date.now() - 1000).toISOString() } },
    [`riderActiveAssignments/${rider.uid}`]: { riderUid: rider.uid, deliveryId, status: "offered" }
  });
  const result = await decideDelivery({}, rider, deliveryId, { decision: "accept" }, h);
  assert.equal(result.status, "expired");
  assert.equal(h.docs.get(`deliveries/${deliveryId}`).status, "expired");
  assert.equal(h.docs.has(`riderActiveAssignments/${rider.uid}`), false);
});

test("delivery completion rejects unexpected client fields", () => {
  assert.throws(() => parseDeliveryCompletion({ recipientName: "Customer", proofStoragePath: "delivery-proof/d1/photo.jpg", verified: true }), e => e.code === "FIELD_NOT_ALLOWED");
});

test("KYC and delivery proof require verified private Storage metadata", async () => {
  const h = harness();
  h.getStorageObject = async (_env, path) => ({ name: path, size: "2048", contentType: "image/jpeg", metadata: { ownerUid: "someone-else", deliveryId: "wrong" } });
  await assert.rejects(submitRiderKyc({}, rider, { documents: [{ type: "national_id", storagePath: `rider-kyc/${rider.uid}/nid.jpg` }] }, h), e => e.code === "KYC_OBJECT_OWNER_MISMATCH");
});

test("dispatch atomically expires a stale offer and reuses the rider lock", async () => {
  const oldId = "delivery-old-0001";
  const old = { deliveryId: oldId, riderUid: rider.uid, status: "offered", assignment: { offeredAt: new Date(Date.now() - 180000), expiresAt: new Date(Date.now() - 90000), respondedAt: null } };
  const h = harness({ ...dispatchSeed, [`deliveries/${oldId}`]: old, [`riderActiveAssignments/${rider.uid}`]: { riderUid: rider.uid, deliveryId: oldId, status: "offered" } });
  const owner = { uid: "merchant-owner-0001", role: "merchant", permissions: [] };
  const result = await dispatchDelivery({}, owner, "mo-000001", { riderUid: rider.uid }, h);
  assert.equal(h.docs.get(`deliveries/${oldId}`).status, "expired");
  assert.equal(h.docs.get(`riderActiveAssignments/${rider.uid}`).deliveryId, result.delivery.deliveryId);
});

test("proof verification rejects wrong uploader metadata", async () => {
  const deliveryId = "delivery-proof-owner-01";
  const h = harness({ [`deliveries/${deliveryId}`]: { deliveryId, riderUid: rider.uid, status: "picked_up" }, [`riderActiveAssignments/${rider.uid}`]: { riderUid: rider.uid, deliveryId, status: "picked_up" } });
  h.getStorageObject = async (_env, path) => ({ name: path, size: "1000", contentType: "image/jpeg", metadata: { ownerUid: "attacker", deliveryId } });
  await assert.rejects(confirmDelivery({}, rider, deliveryId, { recipientName: "Customer", proofStoragePath: `delivery-proof/${deliveryId}/photo.jpg` }, h), e => e.code === "PROOF_OBJECT_OWNER_MISMATCH");
});
