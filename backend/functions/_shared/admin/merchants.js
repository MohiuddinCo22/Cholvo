import { runTransaction } from "../firestore/transaction.js";
import { createAuditEvent } from "../audit.js";
import { requireObject, requireString, httpError } from "../phase7/validation.js";
const ADMIN_ROLES = new Set(["admin", "super_admin"]);
const now = () => new Date();
function requireAdmin(user) { if (!user || typeof user.uid !== "string" || !user.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required."); if (!ADMIN_ROLES.has(user.role)) throw httpError(403, "ADMIN_ONLY", "Admin permission is required."); }
function id(value, field) { return requireString(value, field, { min: 8, max: 128, pattern: /^[A-Za-z0-9_-]+$/ }); }
export async function setMerchantBlocked(env, user, merchantId, body, options = {}) {
  requireAdmin(user); id(merchantId, "merchantId"); requireObject(body);
  if (typeof body.blocked !== "boolean") throw httpError(400, "INVALID_INPUT", "blocked must be a boolean.");
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = `merchants/${merchantId}`, merchant = await tx.get(path);
    if (!merchant) throw httpError(404, "MERCHANT_NOT_FOUND", "Merchant was not found.");
    const timestamp = now(); let patch; const canonical = Number.isInteger(merchant.schemaVersion) || typeof merchant.ownerUid === "string";
    if (canonical) {
      if (body.blocked && merchant.status === "rejected") throw httpError(409, "MERCHANT_REJECTED", "A rejected merchant cannot be blocked through this action.");
      if (!body.blocked && merchant.status === "rejected") throw httpError(409, "MERCHANT_REJECTED", "A rejected merchant cannot be reactivated through this action.");
      if (!body.blocked && merchant.status !== "suspended") return { ok: true, merchantId, blocked: false, status: merchant.status };
      if (body.blocked && merchant.status === "suspended") return { ok: true, merchantId, blocked: true, status: merchant.status };
      if (!body.blocked && merchant.verification?.status !== "approved") throw httpError(409, "MERCHANT_NOT_VERIFIED", "A merchant must be verified before it can be reactivated.");
      patch = { status: body.blocked ? "suspended" : "active", updatedAt: timestamp };
    } else {
      if (merchant.blocked === body.blocked) return { ok: true, merchantId, blocked: body.blocked, status: body.blocked ? "blocked" : "active" };
      patch = { blocked: body.blocked, updatedAt: timestamp };
    }
    tx.update(path, patch);
    createAuditEvent(tx, { actorUid: user.uid, actorRole: user.role, action: body.blocked ? "merchant.block" : "merchant.unblock", targetType: "merchant", targetId: merchantId, metadata: { source: canonical ? "canonical" : "legacy" } });
    return { ok: true, merchantId, blocked: body.blocked, status: patch.status || (body.blocked ? "blocked" : "active") };
  }, options);
}
export async function decideLegacyMerchantRequest(env, user, requestId, body, options = {}) {
  requireAdmin(user); id(requestId, "requestId"); requireObject(body);
  const decision = requireString(body.decision, "decision", { max: 16 });
  if (!["approve", "reject"].includes(decision)) throw httpError(400, "INVALID_DECISION", "decision must be approve or reject.");
  const merchantUid = decision === "approve" ? id(body.merchantUid, "merchantUid") : null;
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const requestPath = `merchantRequests/${requestId}`, request = await tx.get(requestPath);
    if (!request) throw httpError(404, "MERCHANT_REQUEST_NOT_FOUND", "Merchant request was not found.");
    if (request.status === (decision === "approve" ? "approved" : "rejected")) {
      if (decision === "reject" || request.merchantUid === merchantUid) return { ok: true, requestId, status: request.status, merchantUid: request.merchantUid || null, replayed: true };
    }
    if (request.status !== "pending") throw httpError(409, "MERCHANT_REQUEST_ALREADY_DECIDED", "This merchant request has already been decided.");
    const timestamp = now();
    if (decision === "reject") {
      tx.update(requestPath, { status: "rejected", decidedAt: timestamp, decidedBy: user.uid });
      createAuditEvent(tx, { actorUid: user.uid, actorRole: user.role, action: "merchant.registration.reject", targetType: "merchant_request", targetId: requestId, metadata: {} });
      return { ok: true, requestId, status: "rejected" };
    }
    const merchantPath = `merchants/${merchantUid}`;
    if (await tx.get(merchantPath)) throw httpError(409, "MERCHANT_ACCOUNT_EXISTS", "A merchant document already exists for this account.");
    const mobile = requireString(request.mobile, "request.mobile", { min: 11, max: 11, pattern: /^01[0-9]{9}$/ });
    const merchant = { phone: mobile, businessName: requireString(request.businessName, "request.businessName", { max: 160 }), ownerFirst: typeof request.ownerFirst === "string" ? request.ownerFirst : "", ownerLast: typeof request.ownerLast === "string" ? request.ownerLast : "", businessType: typeof request.businessType === "string" ? request.businessType : "", branches: Number.isInteger(request.branches) ? request.branches : 1, email: typeof request.email === "string" ? request.email : "", businessPhone: typeof request.businessPhone === "string" ? request.businessPhone : mobile, blocked: false, createdAt: timestamp, approvedBy: user.uid };
    tx.create(merchantPath, merchant);
    tx.update(requestPath, { status: "approved", merchantUid, decidedAt: timestamp, decidedBy: user.uid });
    createAuditEvent(tx, { actorUid: user.uid, actorRole: user.role, action: "merchant.registration.approve", targetType: "merchant", targetId: merchantUid, metadata: { requestId } });
    return { ok: true, requestId, status: "approved", merchantUid };
  }, options);
}
export async function reviewMerchantVerification(env, user, merchantId, body, options = {}) {
  requireAdmin(user); id(merchantId, "merchantId"); requireObject(body);
  const decision = requireString(body.decision, "decision", { max: 16 });
  if (!["approve", "reject"].includes(decision)) throw httpError(400, "INVALID_DECISION", "decision must be approve or reject.");
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = `merchants/${merchantId}`, merchant = await tx.get(path);
    if (!merchant) throw httpError(404, "MERCHANT_NOT_FOUND", "Merchant was not found.");
    if (!(Number.isInteger(merchant.schemaVersion) || typeof merchant.ownerUid === "string")) throw httpError(409, "LEGACY_MERCHANT", "This legacy merchant uses the registration approval workflow.");
    if (merchant.status !== "verification_submitted") throw httpError(409, "VERIFICATION_NOT_PENDING", "Merchant verification is not awaiting review.");
    const timestamp = now(), nextStatus = decision === "approve" ? "active" : "rejected";
    tx.update(path, { status: nextStatus, verification: { ...(merchant.verification || {}), status: decision === "approve" ? "approved" : "rejected", reviewedAt: timestamp, reviewedBy: user.uid }, updatedAt: timestamp });
    createAuditEvent(tx, { actorUid: user.uid, actorRole: user.role, action: `merchant.verification.${decision}`, targetType: "merchant", targetId: merchantId, metadata: { documentCount: Array.isArray(merchant.verification?.documents) ? merchant.verification.documents.length : 0 } });
    return { ok: true, merchantId, status: nextStatus, verificationStatus: decision === "approve" ? "approved" : "rejected" };
  }, options);
}
