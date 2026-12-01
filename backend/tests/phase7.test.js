import test from "node:test";
import assert from "node:assert/strict";
import { getUserProfile, updateUserProfile, registerMerchant, submitMerchantVerification, createMerchantBranch, updateMerchantBranchPickupLocation, addMerchantStaff, removeMerchantStaff } from "../functions/_shared/phase7/service.js";
import { parseProfilePatch } from "../functions/_shared/phase7/validation.js";

function fakeRun(initial = {}) {
  const docs = new Map(Object.entries(initial));
  const writes = [];
  const runTransaction = async (_env, callback) => callback({
    get: async path => docs.has(path) ? structuredClone(docs.get(path)) : null,
    create: (path, data) => { if (docs.has(path)) throw Object.assign(new Error("exists"), { status: 409, code: "ALREADY_EXISTS" }); docs.set(path, structuredClone(data)); writes.push(["create", path]); },
    update: (path, patch) => { if (!docs.has(path)) throw new Error("missing"); docs.set(path, { ...docs.get(path), ...structuredClone(patch) }); writes.push(["update", path]); },
    set: (path, data) => docs.set(path, structuredClone(data)),
    delete: path => docs.delete(path)
  });
  return { docs, writes, runTransaction };
}

const user = { uid: "customer_123", role: "customer" };

test("profile defaults safely when no profile exists", async () => {
  const fake = fakeRun({ [`users/${user.uid}`]: { displayName: "Test", passwordHash: "never-return", role: "admin" } });
  const profile = await getUserProfile({}, user, fake);
  assert.equal(profile.uid, user.uid);
  assert.equal(profile.displayName, "Test");
  assert.equal(profile.preferredLanguage, "bn");
  assert.equal("passwordHash" in profile, false);
  assert.equal("role" in profile, false);
});

test("profile update only permits allowlisted fields and persists audit event", async () => {
  const fake = fakeRun();
  const profile = await updateUserProfile({}, user, { displayName: "A Customer", preferredLanguage: "bn" }, fake);
  assert.equal(profile.displayName, "A Customer");
  assert.ok(fake.docs.has(`users/${user.uid}`));
  assert.equal([...fake.docs.keys()].filter(x => x.startsWith("adminAuditLogs/")).length, 1);
  assert.throws(() => parseProfilePatch({ role: "admin" }), /cannot be changed/);
});

test("merchant registration creates merchant and owner membership transactionally", async () => {
  const fake = fakeRun();
  const runIdempotent = async (_env, _meta, handler) => {
    const result = await handler({
      create: (path, data) => { fake.docs.set(path, data); },
      update: () => {}, get: async path => fake.docs.get(path) || null
    });
    return { replayed: false, ...result };
  };
  const result = await registerMerchant({}, user, { name: "Fresh Mart", type: "grocery", phone: "+8801712345678", address: "Chattogram", cityId: "ctg" }, { key: "request-key-123", requestHash: "a".repeat(64) }, { runIdempotent });
  assert.equal(result.status, 201);
  assert.equal(result.body.merchant.ownerUid, user.uid);
  assert.equal(fake.docs.size, 3); // merchant, owner membership, audit event
});

test("merchant registration rejects unsupported types and missing idempotency", async () => {
  await assert.rejects(() => registerMerchant({}, user, { name: "X", type: "unsupported", phone: "12345678", address: "A", cityId: "ctg" }, { key: "abcdefgh", requestHash: "a".repeat(64) }), { code: "INVALID_MERCHANT_TYPE" });
  await assert.rejects(() => registerMerchant({}, user, { name: "X", type: "grocery", phone: "12345678", address: "A", cityId: "ctg" }, null), { code: "IDEMPOTENCY_REQUIRED" });
});

test("verification requires merchant owner and private merchant storage path", async () => {
  const fake = fakeRun({ "merchants/merchant_123": { merchantId: "merchant_123", ownerUid: user.uid, status: "pending_verification" } });
  await assert.rejects(() => submitMerchantVerification({}, user, "merchant_123", { documents: [{ type: "business_license", storagePath: "public/license.pdf" }] }, fake), { code: "INVALID_STORAGE_PATH" });
  const result = await submitMerchantVerification({}, user, "merchant_123", { documents: [{ type: "business_license", storagePath: "merchant-verification/merchant_123/license.pdf" }] }, fake);
  assert.equal(result.status, "verification_submitted");
});

test("branch creation is blocked until merchant activation", async () => {
  const fake = fakeRun({ "merchants/merchant_123": { merchantId: "merchant_123", ownerUid: user.uid, status: "pending_verification" } });
  await assert.rejects(() => createMerchantBranch({}, user, "merchant_123", { name: "Main", address: "A", phone: "12345678", cityId: "ctg" }, fake), { code: "MERCHANT_NOT_ACTIVE" });
});

test("staff creation fails closed without trusted UID verification", async () => {
  await assert.rejects(() => addMerchantStaff({}, user, "merchant_123", { uid: "staff_uid_123", role: "manager" }), { code: "STAFF_IDENTITY_CHECK_NOT_CONFIGURED" });
});

test("branch creation enforces active staff membership permission", async () => {
  const fake = fakeRun({
    "merchants/merchant_123": { merchantId: "merchant_123", ownerUid: "another_owner", status: "active" },
    "merchantStaff/merchant_123_customer_123": { active: true, permissions: ["catalog.manage"] }
  });
  await assert.rejects(() => createMerchantBranch({}, user, "merchant_123", { name: "Branch", address: "A", phone: "12345678", cityId: "ctg" }, fake), { code: "MERCHANT_SCOPE_DENIED" });
});


test("merchant owner can deactivate staff membership with an audit record", async () => {
  const fake = fakeRun({
    "merchants/merchant_123": { merchantId: "merchant_123", ownerUid: user.uid, status: "active" },
    "merchantStaff/merchant_123_staff_uid": { merchantId: "merchant_123", uid: "staff_uid", role: "manager", active: true }
  });
  const result = await removeMerchantStaff({}, user, "merchant_123", "staff_uid", fake);
  assert.equal(result.active, false);
  assert.equal(fake.docs.get("merchantStaff/merchant_123_staff_uid").active, false);
  assert.equal([...fake.docs.keys()].filter(x => x.startsWith("adminAuditLogs/")).length, 1);
});

test("merchant owner can add a verified user with a restricted staff role", async () => {
  const fake = fakeRun({ "merchants/merchant_123": { merchantId: "merchant_123", ownerUid: user.uid, status: "active" } });
  const staff = await addMerchantStaff({}, user, "merchant_123", { uid: "staff_uid_123", role: "catalog_manager" }, { ...fake, verifyUid: async uid => uid });
  assert.equal(staff.active, true);
  assert.deepEqual(staff.permissions, ["catalog.manage"]);
  assert.ok(fake.docs.has("merchantStaff/merchant_123_staff_uid_123"));
});


test("merchant branch pickup GPS can be set only by owner/branch manager and writes audit", async () => {
  const fake = fakeRun({
    "merchants/merchant_123": { merchantId: "merchant_123", ownerUid: user.uid, status: "active" },
    "branches/branch_123": { branchId: "branch_123", merchantId: "merchant_123", active: true },
    "serviceZones/ctg_core": { active: true }
  });
  const result = await updateMerchantBranchPickupLocation({}, user, "merchant_123", "branch_123", { pickupLocation: { latitude: 22.335, longitude: 91.832 }, serviceAreaId: "ctg_core" }, fake);
  assert.deepEqual(result.pickupLocation, { latitude: 22.335, longitude: 91.832 });
  assert.equal(fake.docs.get("branches/branch_123").serviceAreaId, "ctg_core");
  assert.equal([...fake.docs.keys()].filter(x => x.startsWith("adminAuditLogs/")).length, 1);
});

test("merchant branch pickup GPS rejects cross-merchant, unauthorized, invalid and inactive service area", async () => {
  const base = { "merchants/merchant_123": { merchantId: "merchant_123", ownerUid: "another_owner", status: "active" }, "branches/branch_123": { branchId: "branch_123", merchantId: "merchant_123", active: true }, "merchantStaff/merchant_123_customer_123": { active: true, permissions: ["catalog.manage"] } };
  await assert.rejects(updateMerchantBranchPickupLocation({}, user, "merchant_123", "branch_123", { pickupLocation: { latitude: 22, longitude: 181 } }, fakeRun({ ...base, "merchants/merchant_123": { merchantId: "merchant_123", ownerUid: user.uid, status: "active" } })), { code: "INVALID_PICKUP_LOCATION" });
  await assert.rejects(updateMerchantBranchPickupLocation({}, user, "merchant_123", "branch_123", { pickupLocation: { latitude: 22, longitude: 91.8 } }, fakeRun(base)), { code: "MERCHANT_SCOPE_DENIED" });
  await assert.rejects(updateMerchantBranchPickupLocation({}, user, "merchant_123", "branch_123", { pickupLocation: { latitude: 22, longitude: 91.8 } }, fakeRun({ ...base, "branches/branch_123": { branchId: "branch_123", merchantId: "another_merchant", active: true }, "merchantStaff/merchant_123_customer_123": { active: true, permissions: ["branch.manage"] } })), { code: "BRANCH_NOT_FOUND" });
  await assert.rejects(updateMerchantBranchPickupLocation({}, user, "merchant_123", "branch_123", { pickupLocation: { latitude: 22, longitude: 91.8 }, serviceAreaId: "missing_zone" }, fakeRun({ ...base, "merchantStaff/merchant_123_customer_123": { active: true, permissions: ["branch.manage"] } })), { code: "SERVICE_AREA_NOT_FOUND" });
});

test("updating branch pickup GPS without a serviceAreaId preserves the existing service area", async () => {
  const fake = fakeRun({
    "merchants/merchant_123": { merchantId: "merchant_123", ownerUid: user.uid, status: "active" },
    "branches/branch_123": { branchId: "branch_123", merchantId: "merchant_123", active: true, serviceAreaId: "ctg_core" },
    "serviceZones/ctg_core": { active: true }
  });
  const result = await updateMerchantBranchPickupLocation({}, user, "merchant_123", "branch_123", { pickupLocation: { latitude: 22.335, longitude: 91.832 } }, fake);
  assert.equal(result.serviceAreaId, "ctg_core");
  assert.equal(fake.docs.get("branches/branch_123").serviceAreaId, "ctg_core");
});
