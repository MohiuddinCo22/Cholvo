import { httpError, requireDocumentId, requireObject, requireString } from "../phase7/validation.js";

export function parseRiderRegistration(body) {
  requireObject(body);
  const allowed = new Set(["displayName", "phone", "cityId", "vehicleType", "vehicleNumber", "profile"]);
  for (const key of Object.keys(body)) if (!allowed.has(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `Field ${key} is not allowed.`);
  const displayName = requireString(body.displayName, "displayName", { min: 2, max: 100 });
  const phone = requireString(body.phone, "phone", { min: 7, max: 24, pattern: /^\+?[0-9 ()-]+$/ });
  const cityId = requireDocumentId(body.cityId, "cityId");
  const vehicleType = requireString(body.vehicleType, "vehicleType", { max: 24 });
  if (!["bicycle", "motorcycle", "car", "van", "walking", "other"].includes(vehicleType)) throw httpError(400, "INVALID_VEHICLE_TYPE", "Vehicle type is not supported.");
  const vehicleNumber = body.vehicleNumber == null ? null : requireString(body.vehicleNumber, "vehicleNumber", { max: 32 });
  let profile = null;
  if (body.profile != null) {
    requireObject(body.profile, "profile");
    const fields = {
      firstName: 80, lastName: 80, gender: 16, dob: 10, docType: 32, docNumber: 64,
      presentAddress: 300, permanentAddress: 300, city: 80, zone: 100,
      nomineeName: 120, nomineePhone: 24, nomineeNid: 64, nomineeRelation: 32,
      email: 254, licenseNo: 64, referralCode: 64
    };
    for (const key of Object.keys(body.profile)) if (!(key in fields)) throw httpError(400, "FIELD_NOT_ALLOWED", `Profile field ${key} is not allowed.`);
    profile = {};
    for (const [key, max] of Object.entries(fields)) {
      if (body.profile[key] == null || body.profile[key] === "") continue;
      profile[key] = requireString(body.profile[key], `profile.${key}`, { max });
    }
    if (profile.dob && !/^\d{4}-\d{2}-\d{2}$/.test(profile.dob)) throw httpError(400, "INVALID_INPUT", "profile.dob must be YYYY-MM-DD.");
    if (profile.nomineePhone && !/^\+?[0-9 ()-]+$/.test(profile.nomineePhone)) throw httpError(400, "INVALID_INPUT", "profile.nomineePhone is invalid.");
  }
  return { displayName, phone, cityId, vehicleType, vehicleNumber, ...(profile ? { profile } : {}) };
}

export function parseKyc(body, riderUid) {
  requireObject(body);
  if (Object.keys(body).some(k => k !== "documents")) throw httpError(400, "FIELD_NOT_ALLOWED", "Only documents may be submitted.");
  if (!Array.isArray(body.documents) || body.documents.length < 1 || body.documents.length > 6) throw httpError(400, "INVALID_DOCUMENTS", "Provide 1 to 6 KYC documents.");
  return body.documents.map((doc, i) => {
    requireObject(doc, `documents[${i}]`);
    if (Object.keys(doc).some(k => !["type", "storagePath"].includes(k))) throw httpError(400, "FIELD_NOT_ALLOWED", "KYC document fields are restricted.");
    const type = requireString(doc.type, "document.type", { max: 32 });
    if (!["national_id", "driving_license", "vehicle_registration", "profile_photo", "other"].includes(type)) throw httpError(400, "INVALID_DOCUMENT_TYPE", "KYC document type is not supported.");
    const storagePath = requireString(doc.storagePath, "document.storagePath", { max: 300 });
    if (!storagePath.startsWith(`rider-kyc/${riderUid}/`)) throw httpError(400, "INVALID_STORAGE_PATH", "KYC files must use the rider's private storage path.");
    return { type, storagePath };
  });
}

export function parseLocation(body) {
  requireObject(body);
  if (Object.keys(body).some(k => !["latitude", "longitude", "accuracyMeters", "heading", "speedKph"].includes(k))) throw httpError(400, "FIELD_NOT_ALLOWED", "Location payload contains unsupported fields.");
  const { latitude, longitude } = body;
  if (typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 || typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) throw httpError(400, "INVALID_COORDINATES", "Valid latitude and longitude are required.");
  const optional = (key, max) => body[key] == null ? null : (typeof body[key] === "number" && Number.isFinite(body[key]) && body[key] >= 0 && body[key] <= max ? body[key] : (() => { throw httpError(400, "INVALID_LOCATION_METADATA", `${key} is invalid.`); })());
  return { latitude, longitude, accuracyMeters: optional("accuracyMeters", 10000), heading: optional("heading", 360), speedKph: optional("speedKph", 300) };
}

export function parseDeliveryDecision(body) {
  requireObject(body);
  if (! ["accept", "reject"].includes(body.decision) || Object.keys(body).some(k => !["decision", "reason"].includes(k))) throw httpError(400, "INVALID_DELIVERY_DECISION", "Decision must be accept or reject.");
  const reason = body.reason == null ? null : requireString(body.reason, "reason", { min: 3, max: 240 });
  if (body.decision === "reject" && !reason) throw httpError(400, "REJECTION_REASON_REQUIRED", "A rejection reason is required.");
  return { decision: body.decision, reason };
}

export function parseDeliveryStage(body) {
  requireObject(body);
  if (Object.keys(body).some(k => k !== "stage")) throw httpError(400, "FIELD_NOT_ALLOWED", "Only stage may be supplied.");
  if (!["going_to_pickup", "arrived_pickup", "going_to_customer"].includes(body.stage)) throw httpError(400, "INVALID_DELIVERY_STAGE", "stage must be going_to_pickup, arrived_pickup or going_to_customer.");
  return { stage: body.stage };
}

// proofOptional is only ever true for legacy delivery orders (the legacy Rider App has no proof capture); default stays strict.
export function parseDeliveryCompletion(body, { proofOptional = false } = {}) {
  requireObject(body);
  if (Object.keys(body).some(k => !["recipientName", "proofStoragePath"].includes(k))) throw httpError(400, "FIELD_NOT_ALLOWED", "Only recipientName and proofStoragePath are allowed.");
  if (proofOptional) {
    return {
      recipientName: body.recipientName == null ? null : requireString(body.recipientName, "recipientName", { min: 2, max: 100 }),
      proofStoragePath: body.proofStoragePath == null ? null : requireString(body.proofStoragePath, "proofStoragePath", { max: 300 })
    };
  }
  return {
    recipientName: requireString(body.recipientName, "recipientName", { min: 2, max: 100 }),
    proofStoragePath: requireString(body.proofStoragePath, "proofStoragePath", { max: 300 })
  };
}
