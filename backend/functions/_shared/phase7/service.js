import { runTransaction } from "../firestore/transaction.js";
import { runIdempotent } from "../firestore/idempotency.js";
import { createAuditEvent } from "../audit.js";
import { parseProfilePatch, requireDocumentId, requireObject, requireString, httpError } from "./validation.js";

const now = () => new Date();
const id = () => crypto.randomUUID().replaceAll("-", "");
const merchantTypes = new Set(["grocery", "restaurant", "retail", "pharmacy", "medical", "rental", "service", "other"]);
const staffRoles = new Set(["manager", "catalog_manager", "order_manager", "finance_viewer"]);

function actorUid(user) {
  if (!user || typeof user.uid !== "string" || !user.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  return user.uid;
}


function cleanBusinessInput(body) {
  requireObject(body);
  const name = requireString(body.name, "name", { max: 120 });
  const type = requireString(body.type, "type", { max: 32 });
  if (!merchantTypes.has(type)) throw httpError(400, "INVALID_MERCHANT_TYPE", "Merchant type is not supported.");
  const phone = requireString(body.phone, "phone", { min: 7, max: 24, pattern: /^\+?[0-9 ()-]+$/ });
  const address = requireString(body.address, "address", { max: 500 });
  const cityId = requireString(body.cityId, "cityId", { max: 80 });
  return { name, type, phone, address, cityId };
}

function publicProfile(profile, uid) {
  return {
    uid, schemaVersion: profile?.schemaVersion || 1,
    displayName: typeof profile?.displayName === "string" ? profile.displayName : null,
    photoURL: typeof profile?.photoURL === "string" ? profile.photoURL : null,
    preferredLanguage: typeof profile?.preferredLanguage === "string" ? profile.preferredLanguage : "bn",
    createdAt: profile?.createdAt || null, updatedAt: profile?.updatedAt || null
  };
}

export async function getUserProfile(env, user, options = {}) {
  const uid = actorUid(user);
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => publicProfile(await tx.get(`users/${uid}`), uid), options);
}

export async function updateUserProfile(env, user, body, options = {}) {
  const uid = actorUid(user);
  const patch = parseProfilePatch(body);
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = `users/${uid}`;
    const current = await tx.get(path);
    const timestamp = now();
    const next = { ...(current || { schemaVersion: 1, uid, createdAt: timestamp }), ...patch, updatedAt: timestamp };
    if (current) tx.update(path, { ...patch, updatedAt: timestamp });
    else tx.create(path, next);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "customer", action: "profile.update", targetType: "user", targetId: uid, metadata: { fields: Object.keys(patch) } });
    return publicProfile(next, uid);
  }, options);
}

export async function registerMerchant(env, user, body, idempotency, options = {}) {
  const uid = actorUid(user);
  const input = cleanBusinessInput(body);
  if (!idempotency || !idempotency.key || !idempotency.requestHash) throw httpError(400, "IDEMPOTENCY_REQUIRED", "Idempotency-Key and request hash are required.");
  const run = options.runIdempotent || runIdempotent;
  const merchantId = id();
  return run(env, { scope: `merchant.register:${uid}`, key: idempotency.key, requestHash: idempotency.requestHash, actorUid: uid }, async tx => {
    const timestamp = now();
    const merchant = {
      schemaVersion: 1, merchantId, ownerUid: uid, staffUids: [], name: input.name, type: input.type,
      phone: input.phone, address: input.address, cityId: input.cityId,
      status: "pending_verification", verification: { status: "not_submitted", submittedAt: null, reviewedAt: null, reviewedBy: null },
      createdAt: timestamp, updatedAt: timestamp
    };
    tx.create(`merchants/${merchantId}`, merchant);
    tx.create(`merchantStaff/${merchantId}_${uid}`, { schemaVersion: 1, merchantId, uid, role: "owner", active: true, permissions: ["merchant.manage", "branch.manage", "catalog.manage", "orders.manage", "staff.manage", "finance.read"], createdAt: timestamp });
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "customer", action: "merchant.register", targetType: "merchant", targetId: merchantId, metadata: { type: input.type } });
    return { status: 201, body: { ok: true, merchant } };
  }, options);
}

export async function submitMerchantVerification(env, user, merchantId, body, options = {}) {
  const uid = actorUid(user); requireDocumentId(merchantId, "merchantId"); requireObject(body);
  const documentTypes = ["business_license", "tax_document", "owner_identity", "other"];
  if (!Array.isArray(body.documents) || body.documents.length < 1 || body.documents.length > 8) throw httpError(400, "INVALID_DOCUMENTS", "Provide between 1 and 8 verification documents.");
  const documents = body.documents.map((item, index) => {
    requireObject(item, `documents[${index}]`);
    const type = requireString(item.type, "document type", { max: 32 });
    if (!documentTypes.includes(type)) throw httpError(400, "INVALID_DOCUMENT_TYPE", "A document type is not supported.");
    const storagePath = requireString(item.storagePath, "storagePath", { max: 300 });
    if (!storagePath.startsWith(`merchant-verification/${merchantId}/`)) throw httpError(400, "INVALID_STORAGE_PATH", "Verification files must use the merchant's private storage path.");
    return { type, storagePath };
  });
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = `merchants/${merchantId}`; const merchant = await tx.get(path);
    if (!merchant) throw httpError(404, "MERCHANT_NOT_FOUND", "Merchant was not found.");
    if (merchant.ownerUid !== uid) throw httpError(403, "MERCHANT_SCOPE_DENIED", "Only the merchant owner can submit verification.");
    if (!["pending_verification", "rejected"].includes(merchant.status)) throw httpError(409, "INVALID_MERCHANT_STATE", "Verification cannot be submitted in the current state.");
    const timestamp = now();
    tx.update(path, { status: "verification_submitted", verification: { status: "submitted", documents, submittedAt: timestamp, reviewedAt: null, reviewedBy: null }, updatedAt: timestamp });
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "merchant", action: "merchant.verification.submit", targetType: "merchant", targetId: merchantId, metadata: { documentCount: documents.length } });
    return { merchantId, status: "verification_submitted" };
  }, options);
}

export async function createMerchantBranch(env, user, merchantId, body, options = {}) {
  const uid = actorUid(user); requireDocumentId(merchantId, "merchantId"); requireObject(body);
  const name = requireString(body.name, "name", { max: 100 });
  const address = requireString(body.address, "address", { max: 500 });
  const phone = requireString(body.phone, "phone", { min: 7, max: 24, pattern: /^\+?[0-9 ()-]+$/ });
  const cityId = requireString(body.cityId, "cityId", { max: 80 });
  // Optional canonical dispatch fields. Existing branches remain valid but cannot
  // receive automatic dispatch until an admin/merchant supplies verified GPS.
  const pickupLocation = body.pickupLocation == null ? null : (() => {
    const value = body.pickupLocation;
    if (!value || typeof value !== "object" || Array.isArray(value)
      || !Number.isFinite(value.latitude) || value.latitude < -90 || value.latitude > 90
      || !Number.isFinite(value.longitude) || value.longitude < -180 || value.longitude > 180) {
      throw httpError(400, "INVALID_PICKUP_LOCATION", "pickupLocation must contain valid latitude and longitude.");
    }
    return { latitude: value.latitude, longitude: value.longitude };
  })();
  const serviceAreaId = body.serviceAreaId == null ? null : requireString(body.serviceAreaId, "serviceAreaId", { max: 80 });
  const branchId = id(); const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const merchant = await tx.get(`merchants/${merchantId}`);
    if (!merchant) throw httpError(404, "MERCHANT_NOT_FOUND", "Merchant was not found.");
    if (merchant.ownerUid !== uid) {
      const membership = await tx.get(`merchantStaff/${merchantId}_${uid}`);
      if (!membership?.active || !Array.isArray(membership.permissions) || !membership.permissions.includes("branch.manage")) {
        throw httpError(403, "MERCHANT_SCOPE_DENIED", "You do not have permission to manage branches.");
      }
    }
    if (merchant.status !== "active") throw httpError(409, "MERCHANT_NOT_ACTIVE", "Branches can be added after merchant approval.");
    const timestamp = now(); const branch = { schemaVersion: 1, branchId, merchantId, name, address, phone, cityId, ...(pickupLocation ? { pickupLocation } : {}), ...(serviceAreaId ? { serviceAreaId } : {}), active: true, createdAt: timestamp, updatedAt: timestamp };
    tx.create(`branches/${branchId}`, branch);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "merchant", action: "merchant.branch.create", targetType: "branch", targetId: branchId, metadata: { merchantId } });
    return branch;
  }, options);
}

export async function addMerchantStaff(env, user, merchantId, body, options = {}) {
  const uid = actorUid(user); requireDocumentId(merchantId, "merchantId"); requireObject(body);
  const staffUid = requireString(body.uid, "uid", { min: 1, max: 128 });
  const role = requireString(body.role, "role", { max: 40 });
  if (!staffRoles.has(role)) throw httpError(400, "INVALID_STAFF_ROLE", "Staff role is not supported.");
  if (typeof options.verifyUid !== "function") throw httpError(501, "STAFF_IDENTITY_CHECK_NOT_CONFIGURED", "Trusted staff identity verification is not configured.");
  const verifiedUid = await options.verifyUid(staffUid);
  if (!verifiedUid || verifiedUid !== staffUid || staffUid === uid) throw httpError(404, "USER_NOT_FOUND", "A matching eligible user was not found.");
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const merchant = await tx.get(`merchants/${merchantId}`);
    if (!merchant) throw httpError(404, "MERCHANT_NOT_FOUND", "Merchant was not found.");
    if (merchant.ownerUid !== uid) throw httpError(403, "MERCHANT_SCOPE_DENIED", "Only the merchant owner can manage staff.");
    const staffPath = `merchantStaff/${merchantId}_${staffUid}`;
    const existing = await tx.get(staffPath);
    if (existing?.active) throw httpError(409, "STAFF_ALREADY_ACTIVE", "This user is already an active member.");
    const staff = { schemaVersion: 1, merchantId, uid: staffUid, role, active: true, permissions: role === "manager" ? ["branch.manage", "catalog.manage", "orders.manage"] : role === "catalog_manager" ? ["catalog.manage"] : role === "order_manager" ? ["orders.manage"] : ["finance.read"], createdAt: now(), updatedAt: now() };
    if (existing) tx.update(staffPath, staff); else tx.create(staffPath, staff);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "merchant", action: "merchant.staff.add", targetType: "merchant", targetId: merchantId, metadata: { staffUid, role } });
    return staff;
  }, options);
}



export async function updateMerchantBranchPickupLocation(env, user, merchantId, branchId, body, options = {}) {
  const uid = actorUid(user); requireDocumentId(merchantId, "merchantId"); requireDocumentId(branchId, "branchId"); requireObject(body);
  const allowed = new Set(["pickupLocation", "serviceAreaId"]);
  if (Object.keys(body).some(key => !allowed.has(key))) throw httpError(400, "FIELD_NOT_ALLOWED", "Only pickupLocation and serviceAreaId may be supplied.");
  const value = body.pickupLocation;
  if (!value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).some(key => !["latitude", "longitude"].includes(key))
    || !Number.isFinite(value.latitude) || value.latitude < -90 || value.latitude > 90
    || !Number.isFinite(value.longitude) || value.longitude < -180 || value.longitude > 180) {
    throw httpError(400, "INVALID_PICKUP_LOCATION", "pickupLocation must contain valid latitude and longitude.");
  }
  const pickupLocation = { latitude: value.latitude, longitude: value.longitude };
  const serviceAreaIdProvided = Object.prototype.hasOwnProperty.call(body, "serviceAreaId");
  const requestedServiceAreaId = !serviceAreaIdProvided || body.serviceAreaId == null || body.serviceAreaId === "" ? null : requireString(body.serviceAreaId, "serviceAreaId", { max: 80, pattern: /^[A-Za-z0-9_-]+$/ });
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const merchant = await tx.get(`merchants/${merchantId}`);
    if (!merchant) throw httpError(404, "MERCHANT_NOT_FOUND", "Merchant was not found.");
    if (merchant.ownerUid !== uid) {
      const membership = await tx.get(`merchantStaff/${merchantId}_${uid}`);
      if (!membership?.active || !Array.isArray(membership.permissions) || !membership.permissions.includes("branch.manage")) throw httpError(403, "MERCHANT_SCOPE_DENIED", "You do not have permission to manage branches.");
    }
    const path = `branches/${branchId}`; const branch = await tx.get(path);
    if (!branch || branch.merchantId !== merchantId) throw httpError(404, "BRANCH_NOT_FOUND", "Branch was not found for this merchant.");
    if (branch.active !== true) throw httpError(409, "BRANCH_INACTIVE", "Pickup GPS cannot be changed for an inactive branch.");
    const serviceAreaId = serviceAreaIdProvided ? requestedServiceAreaId : (branch.serviceAreaId || null);
    if (serviceAreaId) { const area = await tx.get(`serviceZones/${serviceAreaId}`); if (!area || area.active === false) throw httpError(400, "SERVICE_AREA_NOT_FOUND", "The selected service area does not exist or is inactive."); }
    const timestamp = now();
    tx.update(path, { pickupLocation, serviceAreaId, pickupLocationUpdatedAt: timestamp, pickupLocationUpdatedBy: uid, updatedAt: timestamp });
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "merchant", action: "merchant.branch.pickup_location.update", targetType: "branch", targetId: branchId, metadata: { merchantId, hasServiceArea: Boolean(serviceAreaId) } });
    return { ok: true, merchantId, branchId, pickupLocation, serviceAreaId, updatedAt: timestamp };
  }, options);
}

export async function getMerchantForActor(env, user, merchantId, options = {}) {
  const uid = actorUid(user); requireDocumentId(merchantId, "merchantId"); const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const merchant = await tx.get(`merchants/${merchantId}`);
    if (!merchant) throw httpError(404, "MERCHANT_NOT_FOUND", "Merchant was not found.");
    if (merchant.ownerUid !== uid) {
      const membership = await tx.get(`merchantStaff/${merchantId}_${uid}`);
      if (!membership?.active) throw httpError(403, "MERCHANT_SCOPE_DENIED", "You do not have access to this merchant.");
    }
    return merchant;
  }, options);
}


export async function removeMerchantStaff(env, user, merchantId, staffUid, options = {}) {
  const uid = actorUid(user); requireDocumentId(merchantId, "merchantId");
  const targetUid = requireString(staffUid, "staffUid", { min: 1, max: 128 });
  if (targetUid === uid) throw httpError(400, "OWNER_CANNOT_REMOVE_SELF", "The merchant owner cannot remove their own membership.");
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const merchant = await tx.get(`merchants/${merchantId}`);
    if (!merchant) throw httpError(404, "MERCHANT_NOT_FOUND", "Merchant was not found.");
    if (merchant.ownerUid !== uid) throw httpError(403, "MERCHANT_SCOPE_DENIED", "Only the merchant owner can manage staff.");
    const path = `merchantStaff/${merchantId}_${targetUid}`;
    const membership = await tx.get(path);
    if (!membership || !membership.active || membership.role === "owner") throw httpError(404, "STAFF_NOT_FOUND", "Active staff membership was not found.");
    tx.update(path, { active: false, updatedAt: now() });
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "merchant", action: "merchant.staff.remove", targetType: "merchant", targetId: merchantId, metadata: { staffUid: targetUid } });
    return { ok: true, merchantId, staffUid: targetUid, active: false };
  }, options);
}
