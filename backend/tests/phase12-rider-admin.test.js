import test from "node:test";
import assert from "node:assert/strict";
import { FakeFirestore, opts } from "./helpers/fake-firestore.js";
import { setRiderAdminState, RIDER_ACTIONS } from "../functions/_shared/admin/riders.js";
import { reviewRiderKyc, dispatchDelivery } from "../functions/_shared/logistics/service.js";
import { normalizeRider } from "../functions/_shared/compat/legacy-schema.js";

const env = {};
const T0 = new Date("2026-11-20T10:00:00.000Z");
const admin = { uid: "admin-user-0001", role: "admin" };
const superAdmin = { uid: "super-user-0001", role: "super_admin" };
const IMG = "data:image/jpeg;base64,AAAA";

// ---- identities
const V = "legacy-verified-0001", U = "legacy-unverified-01", P = "legacy-pending-0001", C = "canon-verified-0001", CU = "canon-unverified-001", NL = "NoLoginRiderDocId0001";
const act = (f, id, action, user = admin) => setRiderAdminState(env, user, id, { action }, opts(f));

function world() {
  const f = new FakeFirestore();
  // legacy self-signup rider, approved earlier by an admin, with full KYC evidence, online with a live presence record
  f.seed(`riders/${V}`, { name: "Verified Legacy", phone: "01700000001", approvalStatus: "APPROVED", active: true, isOnline: true, authUid: V, privacyAccepted: true, photo: IMG, approvedAt: T0, riderCode: "10001", vehicleType: "Bike", createdAt: T0 });
  f.seed(`riders/${V}/docs/nidFront`, { data: IMG, createdAt: T0 });
  f.seed(`riderPresence/${V}`, { riderUid: V, online: true, location: { latitude: 22.3, longitude: 91.8 }, locationUpdatedAt: new Date(), updatedAt: T0 });
  // legacy rider approved WITHOUT any KYC (created by the old create-rider.js)
  f.seed(`riders/${U}`, { name: "Admin Created", phone: "01700000002", approvalStatus: "APPROVED", active: true, isOnline: false, authUid: U, createdAt: T0 });
  // legacy pending self-signup with evidence
  f.seed(`riders/${P}`, { name: "Pending One", phone: "01700000003", approvalStatus: "PENDING", active: true, isOnline: false, authUid: P, privacyAccepted: true, photo: IMG, createdAt: T0 });
  f.seed(`riders/${P}/docs/nidFront`, { data: IMG, createdAt: T0 });
  // canonical riders
  f.seed(`riders/${C}`, { schemaVersion: 1, riderUid: C, displayName: "Canon Verified", name: "Canon Verified", phone: "+8801700000004", authUid: C, status: "active", online: true, approvalStatus: "APPROVED", active: true, isOnline: true, riderCode: "10002", verification: { status: "approved", documents: [{ type: "national_id", storagePath: `rider-kyc/${C}/a.jpg` }], submittedAt: T0, reviewedAt: T0, reviewedBy: "admin-user-0001" }, createdAt: T0 });
  f.seed(`riders/${CU}`, { schemaVersion: 1, riderUid: CU, displayName: "Canon Unverified", name: "Canon Unverified", authUid: CU, status: "active", online: false, approvalStatus: "APPROVED", active: true, isOnline: false, verification: { status: "legacy_unverified", documents: [], source: "legacy_admin_created" }, createdAt: T0 });
  // admin-added rider without an app login (random doc id, no authUid, no approvalStatus)
  f.seed(`riders/${NL}`, { name: "Phone Rider", phone: "01700000009", active: true, createdAt: T0 });
  // an order the dispatch tests can use
  f.seed("orders/CHV-ABC234", { tn: "CHV-ABC234", type: "book", status: "Order Received", merchantUid: null, createdAt: T0 });
  return f;
}
const dispatchTo = (f, riderUid) => dispatchDelivery(env, admin, null, { trackingNumber: "CHV-ABC234", riderUid }, opts(f));
const audits = (f, action) => f.list_("adminAuditLogs").map(p => f.plain(p)).filter(a => !action || a.action === action);
const nothingWritten = f => assert.equal(f.list_("adminAuditLogs").length, 0, "no audit event may exist when nothing happened");

// =================================================================== 1. admin-only authorization
test("authorization: every rider action and the KYC review refuse non-admins and anonymous callers, and change nothing", async () => {
  const f = world(); const before = JSON.stringify([...f.docs.keys()].sort());
  for (const user of [{ uid: "ops-user-00001", role: "operations" }, { uid: V, role: "customer" }, { uid: "m-user-000001", role: "merchant" }, { uid: "r-user-000001", role: "rider" }, { uid: "x-user-000001" }]) {
    for (const a of RIDER_ACTIONS) await assert.rejects(act(f, V, a, user), e => e.code === "ADMIN_ONLY" && e.status === 403, `${user.role}:${a}`);
    await assert.rejects(reviewRiderKyc(env, user, P, { decision: "approve" }, opts(f)), e => e.status === 403);
  }
  for (const a of RIDER_ACTIONS) await assert.rejects(setRiderAdminState(env, null, V, { action: a }, opts(f)), e => e.status === 401);
  await assert.rejects(setRiderAdminState(env, {}, V, { action: "block" }, opts(f)), e => e.status === 401);
  assert.equal(JSON.stringify([...f.docs.keys()].sort()), before); assert.equal(f.plain(`riders/${V}`).approvalStatus, "APPROVED"); nothingWritten(f);
});

test("authorization: both admin and super_admin are accepted", async () => {
  const f = world();
  assert.equal((await act(f, V, "deactivate", admin)).changed, true);
  assert.equal((await act(f, V, "activate", superAdmin)).changed, true);
});

// =================================================================== 2. legacy block / unblock
test("legacy block: BLOCKED, forced offline (rider doc + presence), unrelated fields untouched, audited; repeat is a no-op", async () => {
  const f = world(); const before = f.plain(`riders/${V}`);
  const r = await act(f, V, "block");
  assert.deepEqual([r.changed, r.blocked, r.status], [true, true, "suspended"]);
  const after = f.plain(`riders/${V}`);
  assert.equal(after.approvalStatus, "BLOCKED"); assert.equal(after.isOnline, false); assert.equal(after.blockedBy, admin.uid); assert.deepEqual(after.blockedFrom, { status: null, approvalStatus: "APPROVED" });
  for (const k of ["name", "phone", "photo", "riderCode", "active", "authUid", "privacyAccepted", "vehicleType", "approvedAt"]) assert.deepEqual(after[k], before[k], `${k} must not change`);
  assert.equal(fakeRaw(f, V).createdAt.timestampValue, T0.toISOString(), "untouched Timestamp keeps its type");
  assert.equal(f.plain(`riderPresence/${V}`).online, false); assert.equal(f.plain(`riderPresence/${V}`).location, null);
  assert.equal(audits(f, "rider.block").length, 1); assert.equal(audits(f, "rider.block")[0].targetId, V);
  assert.equal((await act(f, V, "block")).changed, false); assert.equal(audits(f).length, 1);
  assert.equal(f.list_("riders/" + V + "/docs").length, 1, "KYC evidence untouched");
});
function fakeRaw(f, id) { return f.raw(`riders/${id}`); }

test("legacy unblock of a KYC-verified rider returns to APPROVED (offline), keeps riderCode, audited", async () => {
  const f = world(); await act(f, V, "block");
  const r = await act(f, V, "unblock");
  assert.deepEqual([r.changed, r.blocked, r.status, r.requiresKycReview], [true, false, "active", false]);
  const d = f.plain(`riders/${V}`); assert.equal(d.approvalStatus, "APPROVED"); assert.equal(d.isOnline, false); assert.equal(d.riderCode, "10001"); assert.equal(d.unblockedBy, admin.uid);
  assert.equal(audits(f, "rider.unblock").length, 1);
  assert.equal((await act(f, V, "unblock")).changed, false, "unblocking a non-blocked rider is a no-op");
});

// =================================================================== 3. canonical block / unblock
test("canonical block/unblock: status suspended/active with mirrors, never online while blocked, ineligible for dispatch", async () => {
  const f = world();
  await dispatchTo(f, C).then(r => assert.equal(r.status, 201)); // eligible before (verified + online)
  const g = world(); await act(g, C, "block");
  const d = g.plain(`riders/${C}`); assert.equal(d.status, "suspended"); assert.equal(d.online, false); assert.equal(d.approvalStatus, "BLOCKED"); assert.equal(d.isOnline, false); assert.equal(d.blockedFrom.status, "active");
  assert.equal(d.verification.status, "approved", "verification record untouched"); assert.equal(d.active, true, "the active flag is not touched by a block");
  assert.equal(normalizeRider(d, C).status, "suspended");
  await assert.rejects(dispatchTo(g, C), e => e.code === "RIDER_UNAVAILABLE");
  await act(g, C, "unblock");
  const u = g.plain(`riders/${C}`); assert.equal(u.status, "active"); assert.equal(u.approvalStatus, "APPROVED"); assert.equal(u.online, false); assert.equal(u.verification.status, "approved");
  assert.equal(g.raw(`riders/${C}`).verification.mapValue.fields.reviewedAt.timestampValue, T0.toISOString(), "nested Timestamps keep their type");
});

test("blocking reports (never cancels) a live delivery and forces the rider offline", async () => {
  const f = world(); f.seed(`riderActiveAssignments/${V}`, { riderUid: V, deliveryId: "delivery-live001" }).seed("deliveries/delivery-live001", { deliveryId: "delivery-live001", riderUid: V, status: "accepted" });
  const r = await act(f, V, "block");
  assert.deepEqual(r.activeDelivery, { deliveryId: "delivery-live001", status: "accepted" });
  assert.equal(f.plain("deliveries/delivery-live001").status, "accepted", "the delivery is NOT changed by a block");
  assert.equal(audits(f, "rider.block")[0].metadata.activeDeliveryId, "delivery-live001");
});

// =================================================================== 4. unverified riders can never become eligible
test("unblocking a rider WITHOUT demonstrable KYC returns them to review, never to active (legacy)", async () => {
  const f = world(); await act(f, U, "block");
  const r = await act(f, U, "unblock");
  assert.deepEqual([r.status, r.requiresKycReview], ["pending_verification", true]);
  assert.equal(f.plain(`riders/${U}`).approvalStatus, "PENDING");
  await assert.rejects(dispatchTo(f, U), e => e.code === "RIDER_UNAVAILABLE");
  assert.equal((await act(f, U, "activate")).changed, false, "active flag is already true, so Activate is a no-op and cannot promote a pending rider");
  assert.equal(f.plain(`riders/${U}`).approvalStatus, "PENDING");
});

test("unblock: legacy rider missing any one KYC element (photo, nidFront, approvedAt, privacy flag) goes to review", async () => {
  for (const [name, mutate] of [["no photo", d => { delete d.photo; }], ["no approvedAt", d => { delete d.approvedAt; }], ["no privacy flag", d => { d.privacyAccepted = false; }]]) {
    const f = world(); const d = f.plain(`riders/${V}`); mutate(d); f.seed(`riders/${V}`, d);
    await act(f, V, "block"); const r = await act(f, V, "unblock"); assert.equal(r.requiresKycReview, true, name); assert.equal(f.plain(`riders/${V}`).approvalStatus, "PENDING", name);
  }
  const f = world(); f.docs.delete(`riders/${V}/docs/nidFront`); await act(f, V, "block"); assert.equal((await act(f, V, "unblock")).requiresKycReview, true, "no nidFront");
});

test("unblock (canonical): legacy_unverified -> pending_verification; submitted -> verification_submitted; previously rejected -> rejected", async () => {
  const f = world(); await act(f, CU, "block"); const r = await act(f, CU, "unblock");
  assert.equal(r.status, "pending_verification"); assert.equal(f.plain(`riders/${CU}`).status, "pending_verification"); assert.equal(f.plain(`riders/${CU}`).approvalStatus, "PENDING"); assert.equal(f.plain(`riders/${CU}`).verification.status, "legacy_unverified");
  await assert.rejects(dispatchTo(f, CU), e => e.code === "RIDER_UNAVAILABLE");
  const g = world(); g.seed("riders/canon-submitted-001", { schemaVersion: 1, riderUid: "canon-submitted-001", authUid: "canon-submitted-001", status: "suspended", approvalStatus: "BLOCKED", active: true, verification: { status: "submitted", documents: [{}] } });
  assert.equal((await act(g, "canon-submitted-001", "unblock")).status, "verification_submitted");
  const h = world(); h.seed("riders/canon-rejected-001", { schemaVersion: 1, riderUid: "canon-rejected-001", authUid: "canon-rejected-001", status: "suspended", approvalStatus: "BLOCKED", active: true, blockedFrom: { status: "rejected" }, verification: { status: "rejected" } });
  assert.equal((await act(h, "canon-rejected-001", "unblock")).status, "rejected");
  const i = world(); i.seed(`riders/${P}`, { ...i.plain(`riders/${P}`), approvalStatus: "REJECTED" }); await act(i, P, "block"); assert.equal((await act(i, P, "unblock")).status, "rejected", "a rejected rider blocked and unblocked is still rejected");
});

test("after unblock-to-review the ONLY way back to active is the KYC review (evidence enforced)", async () => {
  const f = world(); await act(f, P, "block"); const r = await act(f, P, "unblock"); assert.equal(r.status, "pending_verification");
  await reviewRiderKyc(env, admin, P, { decision: "approve" }, opts(f));
  assert.equal(f.plain(`riders/${P}`).approvalStatus, "APPROVED");
  const g = world(); await act(g, U, "block"); await act(g, U, "unblock");
  await assert.rejects(reviewRiderKyc(env, admin, U, { decision: "approve" }, opts(g)), e => e.code === "KYC_NOT_SUBMITTED");
  assert.equal(g.plain(`riders/${U}`).approvalStatus, "PENDING");
});

test("activate/deactivate: the active flag is an operational pause and never grants eligibility", async () => {
  const f = world();
  const d = await act(f, V, "deactivate");
  assert.deepEqual([d.changed, d.active, d.status], [true, false, "suspended"]);
  const doc = f.plain(`riders/${V}`); assert.equal(doc.active, false); assert.equal(doc.isOnline, false); assert.equal(doc.approvalStatus, "APPROVED", "deactivate does not touch KYC state"); assert.equal(doc.deactivatedBy, admin.uid);
  assert.equal(f.plain(`riderPresence/${V}`).online, false);
  await assert.rejects(dispatchTo(f, V), e => e.code === "RIDER_UNAVAILABLE");
  assert.equal((await act(f, V, "deactivate")).changed, false);
  const a = await act(f, V, "activate"); assert.deepEqual([a.changed, a.active, a.status], [true, true, "active"]);
  assert.equal(f.plain(`riders/${V}`).isOnline, false, "activation never puts a rider online"); assert.equal(f.plain(`riders/${V}`).approvalStatus, "APPROVED");
  assert.equal((await act(f, V, "activate")).changed, false);
});

test("activate refuses riders that are not approved or are blocked (activation is not approval)", async () => {
  const f = world();
  f.seed(`riders/${P}`, { ...f.plain(`riders/${P}`), active: false });
  f.seed("riders/rej-rider-00001", { name: "Rej", approvalStatus: "REJECTED", active: false, authUid: "rej-rider-00001" });
  await assert.rejects(act(f, P, "activate"), e => e.code === "RIDER_NOT_APPROVED" && e.status === 409);
  await assert.rejects(act(f, "rej-rider-00001", "activate"), e => e.code === "RIDER_NOT_APPROVED");
  f.seed("riders/blocked-rider-001", { name: "B", approvalStatus: "BLOCKED", active: false, authUid: "blocked-rider-001" });
  await assert.rejects(act(f, "blocked-rider-001", "activate"), e => e.code === "RIDER_BLOCKED");
  f.seed("riders/canon-pending-0001", { schemaVersion: 1, riderUid: "canon-pending-0001", authUid: "canon-pending-0001", status: "pending_verification", approvalStatus: "PENDING", active: false, verification: { status: "not_submitted" } });
  await assert.rejects(act(f, "canon-pending-0001", "activate"), e => e.code === "RIDER_NOT_APPROVED");
  assert.equal(f.plain("riders/canon-pending-0001").active, false);
});

test("canonical deactivate: status stays active, effective eligibility is suspended, and it is NOT reported as drift", async () => {
  const f = world(); await act(f, C, "deactivate");
  const d = f.plain(`riders/${C}`); assert.equal(d.status, "active"); assert.equal(d.active, false); assert.equal(d.online, false);
  const v = normalizeRider(d, C); assert.equal(v.status, "suspended"); assert.equal(v.drift, null);
  assert.equal(normalizeRider({ ...d, deactivatedBy: undefined }, C).drift, "legacy_mirror_more_restrictive", "an undeclared active:false is still drift");
  await assert.rejects(dispatchTo(f, C), e => e.code === "RIDER_UNAVAILABLE");
  await act(f, C, "activate"); assert.equal(f.plain(`riders/${C}`).active, true); assert.equal(normalizeRider(f.plain(`riders/${C}`), C).status, "active");
});

test("reopen_review ('Set pending'): legacy active -> PENDING offline; canonical with documents -> submitted and then approvable; without documents -> must resubmit", async () => {
  const f = world(); const r = await act(f, V, "reopen_review");
  assert.deepEqual([r.changed, r.status], [true, "pending_verification"]); assert.equal(f.plain(`riders/${V}`).approvalStatus, "PENDING"); assert.equal(f.plain(`riders/${V}`).isOnline, false); assert.equal(f.plain(`riderPresence/${V}`).online, false);
  assert.equal((await act(f, V, "reopen_review")).changed, false);
  await reviewRiderKyc(env, admin, V, { decision: "approve" }, opts(f)); assert.equal(f.plain(`riders/${V}`).approvalStatus, "APPROVED"); assert.equal(f.plain(`riders/${V}`).riderCode, "10001", "existing riderCode kept");
  const g = world(); const c = await act(g, C, "reopen_review");
  const d = g.plain(`riders/${C}`); assert.equal(c.status, "verification_submitted"); assert.equal(d.verification.status, "submitted"); assert.equal(d.verification.reviewedBy, null); assert.equal(d.verification.documents.length, 1);
  assert.equal(g.raw(`riders/${C}`).verification.mapValue.fields.submittedAt.timestampValue, T0.toISOString(), "unrelated nested Timestamp preserved");
  await reviewRiderKyc(env, admin, C, { decision: "approve" }, opts(g)); assert.equal(g.plain(`riders/${C}`).status, "active"); assert.equal(g.plain(`riders/${C}`).riderCode, "10002");
  const h = world(); assert.equal((await act(h, CU, "reopen_review")).status, "pending_verification"); assert.equal(h.plain(`riders/${CU}`).verification.status, "not_submitted");
  await assert.rejects(reviewRiderKyc(env, admin, CU, { decision: "approve" }, opts(h)), e => e.code === "KYC_NOT_SUBMITTED");
  const k = world(); await act(k, V, "block"); await assert.rejects(act(k, V, "reopen_review"), e => e.code === "RIDER_BLOCKED");
});

// =================================================================== 5-6. KYC approval (existing endpoint, behaviour preserved)
test("KYC approve with valid legacy evidence: active, riderCode 10001, counter 10002, legacy mirror, audit with the code", async () => {
  const f = world(); const r = await reviewRiderKyc(env, admin, P, { decision: "approve" }, opts(f));
  assert.deepEqual([r.status, r.verificationStatus], ["active", "approved"]);
  const d = f.plain(`riders/${P}`);
  assert.equal(d.approvalStatus, "APPROVED"); assert.equal(d.status, "active"); assert.equal(d.riderCode, "10001"); assert.equal(f.plain("config/riderCounter").next, 10002);
  assert.equal(d.verification.source, "legacy_kyc_review"); assert.equal(d.verification.reviewedBy, admin.uid); assert.ok(f.raw(`riders/${P}`).approvedAt.timestampValue);
  assert.equal(d.name, "Pending One"); assert.equal(d.photo, IMG, "legacy evidence kept on the document");
  assert.equal(f.plain(`riders/${P}/docs/nidFront`).data, IMG);
  const a = audits(f, "rider.kyc.approve"); assert.equal(a.length, 1); assert.equal(a[0].metadata.riderCode, "10001");
});

test("KYC approve WITHOUT the required evidence fails and writes nothing (no counter, no code, no audit)", async () => {
  for (const [name, mutate] of [["no photo", f => { const d = f.plain(`riders/${P}`); delete d.photo; f.seed(`riders/${P}`, d); }], ["no nidFront", f => f.docs.delete(`riders/${P}/docs/nidFront`)], ["neither", f => { const d = f.plain(`riders/${P}`); delete d.photo; f.seed(`riders/${P}`, d); f.docs.delete(`riders/${P}/docs/nidFront`); }], ["empty photo", f => f.seed(`riders/${P}`, { ...f.plain(`riders/${P}`), photo: "" })]]) {
    const f = world(); mutate(f);
    await assert.rejects(reviewRiderKyc(env, admin, P, { decision: "approve" }, opts(f)), e => e.code === "KYC_NOT_SUBMITTED" && e.status === 409, name);
    assert.equal(f.plain(`riders/${P}`).approvalStatus, "PENDING", name); assert.equal(f.plain(`riders/${P}`).riderCode, undefined); assert.equal(f.exists("config/riderCounter"), false, name); nothingWritten(f);
  }
  const g = world(); g.seed("riders/canon-nokyc-0001", { schemaVersion: 1, riderUid: "canon-nokyc-0001", status: "pending_verification", verification: { status: "not_submitted" } });
  await assert.rejects(reviewRiderKyc(env, admin, "canon-nokyc-0001", { decision: "approve" }, opts(g)), e => e.code === "KYC_NOT_SUBMITTED");
});

// =================================================================== 7. KYC rejection with a reason
test("KYC reject with a meaningful reason: REJECTED, reason stored on the rider and in the audit event", async () => {
  const f = world(); const r = await reviewRiderKyc(env, admin, P, { decision: "reject", reason: "NID photo is blurry" }, opts(f));
  assert.deepEqual([r.status, r.verificationStatus], ["rejected", "rejected"]);
  const d = f.plain(`riders/${P}`); assert.equal(d.approvalStatus, "REJECTED"); assert.equal(d.verification.rejectionReason, "NID photo is blurry"); assert.equal(d.riderCode, undefined); assert.equal(f.exists("config/riderCounter"), false, "rejection never consumes a rider code");
  assert.equal(audits(f, "rider.kyc.reject")[0].metadata.reason, "NID photo is blurry");
  const bn = world(); await reviewRiderKyc(env, admin, P, { decision: "reject", reason: "ছবি অস্পষ্ট" }, opts(bn)); assert.equal(bn.plain(`riders/${P}`).approvalStatus, "REJECTED");
});

test("KYC reject refuses missing or meaningless reasons", async () => {
  for (const reason of [undefined, null, "", "   ", "ab", "abc", "....", "!!!!!", "a.b.", "x".repeat(241)]) {
    const f = world();
    await assert.rejects(reviewRiderKyc(env, admin, P, { decision: "reject", ...(reason === undefined ? {} : { reason }) }, opts(f)), e => e.status === 400, JSON.stringify(reason));
    assert.equal(f.plain(`riders/${P}`).approvalStatus, "PENDING"); nothingWritten(f);
  }
});

// =================================================================== 8. rider code
test("riderCode: sequential approvals get 10001, 10002 …; existing codes are kept; a configured counter is honoured", async () => {
  const f = world(); f.seed("riders/legacy-pending-0002", { ...f.plain(`riders/${P}`), authUid: "legacy-pending-0002" }); f.seed("riders/legacy-pending-0002/docs/nidFront", { data: IMG });
  await reviewRiderKyc(env, admin, P, { decision: "approve" }, opts(f)); await reviewRiderKyc(env, admin, "legacy-pending-0002", { decision: "approve" }, opts(f));
  assert.deepEqual([f.plain(`riders/${P}`).riderCode, f.plain("riders/legacy-pending-0002").riderCode, f.plain("config/riderCounter").next], ["10001", "10002", 10003]);
  const g = world(); g.seed("config/riderCounter", { next: 20000 }); await reviewRiderKyc(env, admin, P, { decision: "approve" }, opts(g)); assert.equal(g.plain(`riders/${P}`).riderCode, "20000"); assert.equal(g.plain("config/riderCounter").next, 20001);
  const h = world(); h.seed("config/riderCounter", { next: 30000 }); h.seed(`riders/${P}`, { ...h.plain(`riders/${P}`), riderCode: "10077" }); await reviewRiderKyc(env, admin, P, { decision: "approve" }, opts(h));
  assert.equal(h.plain(`riders/${P}`).riderCode, "10077"); assert.equal(h.plain("config/riderCounter").next, 30000, "an existing code does not advance the counter");
});

test("riderCode: three concurrent approvals of different riders get three DIFFERENT codes (no duplicates)", async () => {
  const f = world(); const ids = ["legacy-pending-0002", "legacy-pending-0003", "legacy-pending-0004"];
  for (const id of ids) { f.seed(`riders/${id}`, { ...f.plain(`riders/${P}`), authUid: id, name: id }); f.seed(`riders/${id}/docs/nidFront`, { data: IMG }); }
  await Promise.all(ids.map(id => reviewRiderKyc(env, admin, id, { decision: "approve" }, opts(f))));
  const codes = ids.map(id => f.plain(`riders/${id}`).riderCode).sort();
  assert.deepEqual(codes, ["10001", "10002", "10003"]); assert.equal(f.plain("config/riderCounter").next, 10004); assert.ok(f.stats.aborts >= 1, "the conflict must really have been detected and retried");
});

// =================================================================== 9. duplicate approval / idempotency
test("duplicate approval: the second request is refused (409), the code and counter do not change, one audit event", async () => {
  const f = world(); await reviewRiderKyc(env, admin, P, { decision: "approve" }, opts(f));
  await assert.rejects(reviewRiderKyc(env, admin, P, { decision: "approve" }, opts(f)), e => e.code === "KYC_NOT_SUBMITTED" && e.status === 409);
  assert.equal(f.plain(`riders/${P}`).riderCode, "10001"); assert.equal(f.plain("config/riderCounter").next, 10002); assert.equal(audits(f, "rider.kyc.approve").length, 1);
});

test("concurrent duplicate approval of the SAME rider: exactly one succeeds, the counter advances once", async () => {
  const f = world();
  const results = await Promise.allSettled([reviewRiderKyc(env, admin, P, { decision: "approve" }, opts(f)), reviewRiderKyc(env, admin, P, { decision: "approve" }, opts(f)), reviewRiderKyc(env, super_(), P, { decision: "approve" }, opts(f))]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1); assert.ok(results.filter(r => r.status === "rejected").every(r => r.reason.code === "KYC_NOT_SUBMITTED"));
  assert.equal(f.plain("config/riderCounter").next, 10002); assert.equal(audits(f, "rider.kyc.approve").length, 1); assert.equal(f.plain(`riders/${P}`).riderCode, "10001");
});
function super_() { return superAdmin; }

test("state actions are idempotent under concurrency: simultaneous block requests write and audit once", async () => {
  const f = world(); const rs = await Promise.all([act(f, V, "block"), act(f, V, "block"), act(f, V, "block")]);
  assert.equal(rs.filter(r => r.changed).length, 1); assert.equal(audits(f, "rider.block").length, 1);
});

// =================================================================== archive (safe replacement for hard delete)
test("archive: soft delete keeps the record, KYC evidence and history; rider becomes ineligible and offline", async () => {
  const f = world(); const r = await act(f, V, "archive");
  assert.deepEqual([r.changed, r.archived, r.blocked, r.active], [true, true, true, false]);
  const d = f.plain(`riders/${V}`); assert.equal(d.archived, true); assert.equal(d.approvalStatus, "BLOCKED"); assert.equal(d.active, false); assert.equal(d.isOnline, false); assert.deepEqual(d.archivedFrom, { status: null, approvalStatus: "APPROVED", active: true });
  for (const k of ["name", "phone", "photo", "riderCode", "authUid"]) assert.ok(d[k] !== undefined, `${k} kept`);
  assert.equal(f.plain(`riders/${V}/docs/nidFront`).data, IMG, "KYC evidence is never deleted"); assert.equal(f.plain(`riderPresence/${V}`).online, false);
  await assert.rejects(dispatchTo(f, V), e => e.code === "RIDER_UNAVAILABLE");
  assert.equal((await act(f, V, "archive")).changed, false); assert.equal(audits(f, "rider.archive").length, 1);
});

test("archive is refused while the rider has a live delivery (assignment) or a live legacy order", async () => {
  const f = world(); f.seed(`riderActiveAssignments/${V}`, { riderUid: V, deliveryId: "delivery-live001" }).seed("deliveries/delivery-live001", { deliveryId: "delivery-live001", riderUid: V, status: "picked_up" });
  await assert.rejects(act(f, V, "archive"), e => e.code === "RIDER_HAS_ACTIVE_DELIVERY" && e.status === 409); assert.equal(f.plain(`riders/${V}`).archived, undefined);
  const g = world(); g.seed("orders/CHV-ORD234", { tn: "CHV-ORD234", status: "On the Way", riderId: V, riderStage: "GOING_TO_CUSTOMER" });
  await assert.rejects(act(g, V, "archive"), e => e.code === "RIDER_HAS_ACTIVE_DELIVERY");
  g.seed("orders/CHV-ORD234", { tn: "CHV-ORD234", status: "Delivered", riderId: V, riderStage: "DELIVERED" }); assert.equal((await act(g, V, "archive")).archived, true, "a delivered order does not block archiving");
  const h = world(); h.seed("orders/CHV-REJ234", { tn: "CHV-REJ234", status: "Order Received", riderId: V, riderStage: "REJECTED" }); assert.equal((await act(h, V, "archive")).archived, true, "an offer the rider rejected is not a live delivery");
  const i = world(); i.seed(`riderActiveAssignments/${V}`, { riderUid: V, deliveryId: "delivery-old0001" }).seed("deliveries/delivery-old0001", { deliveryId: "delivery-old0001", riderUid: V, status: "offered", assignment: { expiresAt: new Date(Date.now() - 60000) } });
  assert.equal((await act(i, V, "archive")).archived, true, "an expired offer does not block archiving");
});

test("archived riders cannot be unblocked/activated; restore only un-hides, the rider stays blocked until an explicit unblock (with KYC rule)", async () => {
  const f = world(); await act(f, V, "archive");
  await assert.rejects(act(f, V, "unblock"), e => e.code === "RIDER_ARCHIVED"); await assert.rejects(act(f, V, "activate"), e => e.code === "RIDER_ARCHIVED"); await assert.rejects(act(f, V, "reopen_review"), e => e.code === "RIDER_ARCHIVED");
  const r = await act(f, V, "restore"); assert.deepEqual([r.changed, r.archived, r.blocked, r.active], [true, false, true, false]); assert.equal(f.plain(`riders/${V}`).approvalStatus, "BLOCKED");
  assert.equal((await act(f, V, "restore")).changed, false);
  await assert.rejects(dispatchTo(f, V), e => e.code === "RIDER_UNAVAILABLE");
  const u = await act(f, V, "unblock");
  assert.deepEqual([u.blocked, u.active, u.status, u.requiresKycReview], [false, false, "suspended", false], "unblocked (KYC verified) but still paused: archive had set active:false");
  await assert.rejects(dispatchTo(f, V), e => e.code === "RIDER_UNAVAILABLE", "still ineligible until an explicit Activate");
  const a = await act(f, V, "activate"); assert.deepEqual([a.active, a.status], [true, "active"]);
});

test("riders without an app login: deactivate/activate/archive/restore work; login-only actions say so; no login fields are invented", async () => {
  const f = world();
  await assert.rejects(act(f, NL, "block"), e => e.code === "RIDER_NO_LOGIN"); await assert.rejects(act(f, NL, "unblock"), e => e.code === "RIDER_NO_LOGIN"); await assert.rejects(act(f, NL, "reopen_review"), e => e.code === "RIDER_NO_LOGIN");
  assert.equal((await act(f, NL, "deactivate")).active, false); assert.equal(f.plain(`riders/${NL}`).isOnline, undefined, "no online fields are written for a rider who cannot log in");
  assert.equal((await act(f, NL, "activate")).active, true);
  const a = await act(f, NL, "archive"); assert.equal(a.archived, true); const d = f.plain(`riders/${NL}`); assert.equal(d.approvalStatus, undefined); assert.equal(d.name, "Phone Rider");
  assert.equal((await act(f, NL, "restore")).archived, false);
});

test("hard deletion is not offered: 'delete' is an invalid action and no record or subcollection is ever removed", async () => {
  const f = world(); await assert.rejects(act(f, V, "delete"), e => e.code === "INVALID_RIDER_ACTION");
  const before = [...f.docs.keys()].filter(k => k.startsWith("riders/")).sort();
  for (const a of ["block", "unblock", "deactivate", "activate", "reopen_review", "archive", "restore"]) await act(f, V, a).catch(() => {});
  for (const k of before) assert.ok(f.docs.has(k), `${k} still exists`);
  assert.ok(!RIDER_ACTIONS.includes("delete"));
});

// =================================================================== 10. missing rider & invalid input
test("missing rider: every action and the KYC review answer 404 RIDER_NOT_FOUND and write nothing", async () => {
  const f = world();
  for (const a of RIDER_ACTIONS) await assert.rejects(act(f, "missing-rider-0001", a), e => e.code === "RIDER_NOT_FOUND" && e.status === 404, a);
  await assert.rejects(reviewRiderKyc(env, admin, "missing-rider-0001", { decision: "approve" }, opts(f)), e => e.code === "RIDER_NOT_FOUND"); nothingWritten(f);
});

test("invalid input: bad ids, bodies, actions and extra fields are 400 and change nothing", async () => {
  const f = world();
  for (const bad of ["short", "has space 123", "../../etc/passwd", "x".repeat(129), "", "rider/with/slash1"]) await assert.rejects(act(f, bad, "block"), e => e.status === 400, JSON.stringify(bad));
  for (const body of [null, undefined, [], "block", 7]) await assert.rejects(setRiderAdminState(env, admin, V, body, opts(f)), e => e.status === 400, JSON.stringify(body));
  await assert.rejects(setRiderAdminState(env, admin, V, {}, opts(f)), e => e.status === 400);
  await assert.rejects(setRiderAdminState(env, admin, V, { action: "explode" }, opts(f)), e => e.code === "INVALID_RIDER_ACTION");
  await assert.rejects(setRiderAdminState(env, admin, V, { action: "block", status: "active" }, opts(f)), e => e.code === "FIELD_NOT_ALLOWED");
  await assert.rejects(setRiderAdminState(env, admin, V, { action: "block", approvalStatus: "APPROVED" }, opts(f)), e => e.code === "FIELD_NOT_ALLOWED");
  await assert.rejects(setRiderAdminState(env, admin, V, { action: 5 }, opts(f)), e => e.status === 400);
  await assert.rejects(reviewRiderKyc(env, admin, V, { decision: "maybe" }, opts(f)), e => e.code === "INVALID_REVIEW");
  await assert.rejects(reviewRiderKyc(env, admin, V, { decision: "approve", extra: 1 }, opts(f)), e => e.code === "INVALID_REVIEW");
  await assert.rejects(reviewRiderKyc(env, admin, "bad id", { decision: "approve" }, opts(f)), e => e.status === 400);
  assert.equal(f.plain(`riders/${V}`).approvalStatus, "APPROVED"); nothingWritten(f);
});

// =================================================================== failure behaviour
test("a failed commit leaves no partial state (block writes rider, presence and audit atomically)", async () => {
  const f = world(); f.failNextCommit(Object.assign(new Error("boom"), { status: 500, code: "INTERNAL" }));
  await assert.rejects(act(f, V, "block"));
  assert.equal(f.plain(`riders/${V}`).approvalStatus, "APPROVED"); assert.equal(f.plain(`riderPresence/${V}`).online, true); nothingWritten(f);
  assert.equal((await act(f, V, "block")).changed, true);
});

test("effective-state helper still fails closed for undeclared drift (Phase 11 behaviour preserved)", () => {
  assert.equal(normalizeRider({ schemaVersion: 1, status: "active", approvalStatus: "BLOCKED" }, C).status, "suspended");
  assert.equal(normalizeRider({ schemaVersion: 1, status: "pending_verification", approvalStatus: "APPROVED" }, C).status, "pending_verification");
});
