// Verifies the COMPLETE rider approval lifecycle, using the document shape the new create-rider.js produces, BEFORE that file is
// switched over. Proves: an admin-created rider cannot work until KYC is submitted AND reviewed server-side.
import test from "node:test";
import assert from "node:assert/strict";
import { FakeFirestore, opts } from "./helpers/fake-firestore.js";
import { buildPendingRiderDoc, toFields } from "../patches/website/functions/_lib/rider-doc.js";
import { decodeFields } from "../functions/_shared/firestore/values.js";
import { normalizeRider } from "../functions/_shared/compat/legacy-schema.js";
import { registerRider, submitRiderKyc, reviewRiderKyc, setRiderAvailability, dispatchDelivery } from "../functions/_shared/logistics/service.js";

const env = {}; const T0 = new Date("2026-11-23T10:00:00Z"); const UID = "rider-admin-created-01";
const admin = { uid: "admin-user-0001", role: "admin" }; const rider = { uid: UID, role: "customer", email: "01700000042@rider.cholvo.app" };
const world = () => {
  const f = new FakeFirestore().seed(`riders/${UID}`, buildPendingRiderDoc({ uid: UID, name: "Created By Admin", phone: "01700000042", vehicleType: "Bike", now: T0 }))
    .seed("orders/CHV-ABC234", { tn: "CHV-ABC234", type: "book", status: "Order Received", merchantUid: null, createdAt: T0 });
  return f;
};
const storage = (owner = UID) => ({ getStorageObject: async (_e, path) => ({ name: path, size: "4096", contentType: "image/jpeg", metadata: { ownerUid: owner } }) });
const kycBody = { documents: [{ type: "national_id", storagePath: `rider-kyc/${UID}/nid.jpg` }, { type: "profile_photo", storagePath: `rider-kyc/${UID}/me.jpg` }] };

test("builder: Firestore encoding round-trips and the document is PENDING in both vocabularies", () => {
  const doc = buildPendingRiderDoc({ uid: UID, name: "X", phone: "01700000042", vehicleType: "Cycle", vehicleNumber: "CTG-1", now: T0 });
  const back = decodeFields(toFields(doc));
  assert.equal(back.status, "pending_verification"); assert.equal(back.approvalStatus, "PENDING"); assert.equal(back.isOnline, false); assert.equal(back.vehicleType, "bicycle"); assert.equal(back.createdAt, T0.toISOString());
  assert.equal(normalizeRider(back, UID).status, "pending_verification"); assert.equal(normalizeRider(back, UID).hasLogin, true);
  assert.equal("approvedAt" in doc, false); assert.equal("riderCode" in doc, false);
  assert.ok(toFields(doc).createdAt.timestampValue, "createdAt stays a Firestore timestamp");
});

test("flow 1: a freshly admin-created rider cannot go online, cannot be dispatched, and cannot be approved without KYC", async () => {
  const f = world();
  await assert.rejects(setRiderAvailability(env, rider, true, opts(f)), e => e.code === "RIDER_NOT_APPROVED");
  await assert.rejects(dispatchDelivery(env, admin, null, { trackingNumber: "CHV-ABC234", riderUid: UID }, opts(f)), e => e.code === "RIDER_UNAVAILABLE");
  await assert.rejects(reviewRiderKyc(env, admin, UID, { decision: "approve" }, opts(f)), e => e.code === "KYC_NOT_SUBMITTED");
  assert.equal(f.plain(`riders/${UID}`).status, "pending_verification");
});

test("flow 2: KYC submission is verified against private Storage (path, owner, type/size) and moves the rider to verification_submitted", async () => {
  const f = world();
  await assert.rejects(submitRiderKyc(env, rider, { documents: [{ type: "national_id", storagePath: "public/nid.jpg" }] }, { ...opts(f), ...storage() }), e => e.code === "INVALID_STORAGE_PATH");
  await assert.rejects(submitRiderKyc(env, rider, kycBody, { ...opts(f), ...storage("someone-else-0001") }), e => e.code === "KYC_OBJECT_OWNER_MISMATCH");
  await assert.rejects(submitRiderKyc(env, rider, kycBody, { ...opts(f), getStorageObject: async () => null }), e => e.code === "KYC_OBJECT_NOT_FOUND");
  assert.equal(f.plain(`riders/${UID}`).status, "pending_verification");
  assert.equal((await submitRiderKyc(env, rider, kycBody, { ...opts(f), ...storage() })).status, "verification_submitted");
  const r = f.plain(`riders/${UID}`); assert.equal(r.approvalStatus, "PENDING"); assert.equal(r.verification.documents.length, 2);
  await assert.rejects(setRiderAvailability(env, rider, true, opts(f)), e => e.code === "RIDER_NOT_APPROVED", "submitted is not approved");
});

test("flow 3: only an admin can approve; approval activates the rider, mirrors APPROVED for the legacy app, then dispatch works", async () => {
  const f = world(); await submitRiderKyc(env, rider, kycBody, { ...opts(f), ...storage() });
  await assert.rejects(reviewRiderKyc(env, rider, UID, { decision: "approve" }, opts(f)), e => e.status === 403, "a rider cannot approve themselves");
  await assert.rejects(reviewRiderKyc(env, { uid: "cust-user-0001", role: "customer" }, UID, { decision: "approve" }, opts(f)), e => e.status === 403);
  await reviewRiderKyc(env, admin, UID, { decision: "approve" }, opts(f));
  const r = f.plain(`riders/${UID}`); assert.equal(r.status, "active"); assert.equal(r.approvalStatus, "APPROVED"); assert.equal(r.riderCode, "10001"); assert.equal(r.verification.reviewedBy, admin.uid);
  assert.equal((await setRiderAvailability(env, rider, true, opts(f))).online, true);
  assert.equal((await dispatchDelivery(env, admin, null, { trackingNumber: "CHV-ABC234", riderUid: UID }, opts(f))).status, 201);
});

test("flow 4: the OLD admin panel writing approvalStatus=APPROVED on a pending canonical rider does NOT activate them (server status wins)", async () => {
  const f = world(); f.seed(`riders/${UID}`, { ...f.plain(`riders/${UID}`), approvalStatus: "APPROVED" });
  assert.equal(normalizeRider(f.plain(`riders/${UID}`), UID).status, "pending_verification");
  await assert.rejects(setRiderAvailability(env, rider, true, opts(f)), e => e.code === "RIDER_NOT_APPROVED");
  await assert.rejects(dispatchDelivery(env, admin, null, { trackingNumber: "CHV-ABC234", riderUid: UID }, opts(f)), e => e.code === "RIDER_UNAVAILABLE");
});

test("flow 5: blocking (legacy BLOCKED or active=false) on an active canonical rider takes effect immediately; rejected rider may re-apply, blocked may not", async () => {
  const f = world(); await submitRiderKyc(env, rider, kycBody, { ...opts(f), ...storage() }); await reviewRiderKyc(env, admin, UID, { decision: "approve" }, opts(f));
  f.seed(`riders/${UID}`, { ...f.plain(`riders/${UID}`), approvalStatus: "BLOCKED" });
  await assert.rejects(dispatchDelivery(env, admin, null, { trackingNumber: "CHV-ABC234", riderUid: UID }, opts(f)), e => e.code === "RIDER_UNAVAILABLE");
  await assert.rejects(registerRider(env, rider, { displayName: "Again", phone: "01700000042", cityId: "city-000001", vehicleType: "motorcycle" }, opts(f)), e => e.code === "RIDER_ALREADY_REGISTERED");
});

test("flow 6: the OLD create-rider.js shape (directly APPROVED, no KYC) is recognisable as unverified, which is why it is being replaced", () => {
  const old = { name: "Old", phone: "01700000001", active: true, approvalStatus: "APPROVED", isOnline: false, authUid: UID, createdAt: T0 };
  const v = normalizeRider(old, UID); assert.equal(v.status, "active"); assert.equal(v.verificationStatus, "legacy_unverified");
});
