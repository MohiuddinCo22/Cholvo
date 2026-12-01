import { getGoogleAccessToken } from "../identity/google-oauth.js";

const MAX_KYC_BYTES = 10 * 1024 * 1024;
const MAX_PROOF_BYTES = 8 * 1024 * 1024;
const KYC_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const PROOF_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function storageConfig(env) {
  const bucket = env.FIREBASE_STORAGE_BUCKET;
  if (typeof bucket !== "string" || !/^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/.test(bucket)) {
    throw new Error("FIREBASE_STORAGE_BUCKET is required and must be a valid bucket name.");
  }
  return bucket;
}

export async function getPrivateStorageObject(env, objectPath, options = {}) {
  if (typeof objectPath !== "string" || !objectPath || objectPath.startsWith("/") || objectPath.includes("..")) {
    throw new TypeError("A valid private Storage object path is required.");
  }
  const bucket = storageConfig(env);
  const fetchImpl = options.fetchImpl || fetch;
  const token = await (options.accessTokenProvider || getGoogleAccessToken)(env, fetchImpl);
  const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectPath)}?fields=name,bucket,size,contentType,metadata`;
  const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Private Storage metadata lookup failed (${response.status}).`);
  const object = await response.json();
  if (object.name !== objectPath || object.bucket !== bucket) return null;
  return object;
}

export async function verifyRiderKycObject(env, objectPath, riderUid, options = {}) {
  const object = await (options.getStorageObject || getPrivateStorageObject)(env, objectPath, options);
  if (!object) throw Object.assign(new Error("KYC object was not found in private Storage."), { status: 422, code: "KYC_OBJECT_NOT_FOUND" });
  const size = Number(object.size);
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_KYC_BYTES || !KYC_TYPES.has(object.contentType)) {
    throw Object.assign(new Error("KYC object type or size is not allowed."), { status: 422, code: "INVALID_KYC_OBJECT" });
  }
  if (object.metadata?.ownerUid !== riderUid) throw Object.assign(new Error("KYC object ownership could not be verified."), { status: 403, code: "KYC_OBJECT_OWNER_MISMATCH" });
  return { name: object.name, contentType: object.contentType, size };
}

export async function verifyDeliveryProofObject(env, objectPath, deliveryId, riderUid, options = {}) {
  const object = await (options.getStorageObject || getPrivateStorageObject)(env, objectPath, options);
  if (!object) throw Object.assign(new Error("Delivery proof object was not found in private Storage."), { status: 422, code: "PROOF_OBJECT_NOT_FOUND" });
  const size = Number(object.size);
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_PROOF_BYTES || !PROOF_TYPES.has(object.contentType)) {
    throw Object.assign(new Error("Delivery proof type or size is not allowed."), { status: 422, code: "INVALID_PROOF_OBJECT" });
  }
  if (object.metadata?.ownerUid !== riderUid || object.metadata?.deliveryId !== deliveryId) {
    throw Object.assign(new Error("Delivery proof ownership could not be verified."), { status: 403, code: "PROOF_OBJECT_OWNER_MISMATCH" });
  }
  return { name: object.name, contentType: object.contentType, size };
}
