// Phase 13A — server-authoritative dispatch settings.
import { runTransaction } from "../firestore/transaction.js";
import { FirestoreRestClient } from "../firestore/client.js";
import { createAuditEvent } from "../audit.js";
import { httpError } from "../phase7/validation.js";

const DEFAULTS = Object.freeze({ autoDispatchEnabled: false, maxActiveOrders: 1, offerTimeoutSeconds: 20, dispatchRadiusKm: 10 });
const isAdmin = user => ["admin", "super_admin"].includes(user?.role);
function requireAdmin(user) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  if (!isAdmin(user)) throw httpError(403, "ADMIN_ONLY", "Admin access is required.");
}
function normalize(doc = {}) {
  doc = doc || {};
  return {
    autoDispatchEnabled: typeof doc.autoDispatchEnabled === "boolean" ? doc.autoDispatchEnabled : DEFAULTS.autoDispatchEnabled,
    maxActiveOrders: Number.isInteger(doc.maxActiveOrders) && doc.maxActiveOrders >= 1 && doc.maxActiveOrders <= 20 ? doc.maxActiveOrders : DEFAULTS.maxActiveOrders,
    offerTimeoutSeconds: Number.isInteger(doc.offerTimeoutSeconds) && doc.offerTimeoutSeconds >= 10 && doc.offerTimeoutSeconds <= 120 ? doc.offerTimeoutSeconds : DEFAULTS.offerTimeoutSeconds,
    dispatchRadiusKm: Number.isFinite(doc.dispatchRadiusKm) && doc.dispatchRadiusKm >= 1 && doc.dispatchRadiusKm <= 100 ? doc.dispatchRadiusKm : DEFAULTS.dispatchRadiusKm
  };
}
export async function getDispatchSettings(env, user, options = {}) {
  requireAdmin(user);
  const client = options.client || new FirestoreRestClient(env, options);
  const doc = await client.get("config/riderSystem");
  return { ok: true, settings: normalize(doc) };
}
export async function updateDispatchSettings(env, user, body, options = {}) {
  requireAdmin(user);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw httpError(400, "INVALID_SETTINGS", "A settings object is required.");
  const allowed = new Set(Object.keys(DEFAULTS));
  if (Object.keys(body).some(key => !allowed.has(key)) || Object.keys(body).length === 0) throw httpError(400, "INVALID_SETTINGS", "Only dispatch settings may be updated.");
  const current = normalize(body);
  for (const [key, value] of Object.entries(body)) {
    if (typeof value !== typeof DEFAULTS[key]) throw httpError(400, "INVALID_SETTINGS", `${key} has an invalid type.`);
    if (key === "maxActiveOrders" && (!Number.isInteger(value) || value < 1 || value > 20)) throw httpError(400, "INVALID_SETTINGS", "maxActiveOrders must be an integer from 1 to 20.");
    if (key === "offerTimeoutSeconds" && (!Number.isInteger(value) || value < 10 || value > 120)) throw httpError(400, "INVALID_SETTINGS", "offerTimeoutSeconds must be an integer from 10 to 120.");
    if (key === "dispatchRadiusKm" && (!Number.isFinite(value) || value < 1 || value > 100)) throw httpError(400, "INVALID_SETTINGS", "dispatchRadiusKm must be from 1 to 100.");
  }
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const existing = await tx.get("config/riderSystem");
    const next = { ...normalize(existing), ...Object.fromEntries(Object.keys(body).map(key => [key, current[key]])), updatedAt: new Date(), updatedBy: user.uid };
    if (existing) tx.update("config/riderSystem", next); else tx.create("config/riderSystem", next);
    createAuditEvent(tx, { actorUid: user.uid, actorRole: user.role, action: "dispatch.settings.update", targetType: "config", targetId: "riderSystem", metadata: { changedKeys: Object.keys(body), maxActiveOrders: next.maxActiveOrders, autoDispatchEnabled: next.autoDispatchEnabled } });
    return { ok: true, settings: normalize(next) };
  }, options);
}
