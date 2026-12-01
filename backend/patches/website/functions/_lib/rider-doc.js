// Pure helpers for functions/api/create-rider.js (Phase 11). No network, no secrets.
// An admin-created rider is created PENDING. It becomes active only through the server KYC review
// (POST /api/admin/riders/{uid}/verification) after KYC evidence exists. Nothing here can create an APPROVED rider.
export const PHONE = /^01[0-9]{9}$/;
const VEHICLE = { Cycle: "bicycle", Bike: "motorcycle", "E-bike": "other" };

export function buildPendingRiderDoc({ uid, name, phone, vehicleType = "", vehicleNumber = "", now = new Date() }) {
  const doc = {
    // canonical (Phase 10) shape
    schemaVersion: 1, riderUid: uid, displayName: name, phone,
    vehicleType: VEHICLE[vehicleType] || "other", legacyVehicleType: vehicleType || null,
    status: "pending_verification", online: false,
    verification: { status: "not_submitted", documents: [], submittedAt: null, reviewedAt: null, reviewedBy: null, source: "admin_created" },
    // legacy mirror (read by the existing Rider App, rules and admin panel)
    name, authUid: uid, approvalStatus: "PENDING", active: true, isOnline: false,
    createdAt: now, updatedAt: now, createdVia: "admin_create_rider"
  };
  if (vehicleNumber) doc.vehicleNumber = vehicleNumber;
  return doc;
}

/** Minimal Firestore REST encoder for the value types used above. */
export function toFields(data) {
  const enc = v => v === null ? { nullValue: null } : v instanceof Date ? { timestampValue: v.toISOString() } : typeof v === "string" ? { stringValue: v }
    : typeof v === "boolean" ? { booleanValue: v } : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
    : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)]));
}
