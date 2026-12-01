const ID_RE = /^[A-Za-z0-9_-]{8,128}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function requireString(value, field, { min = 1, max = 160, pattern } = {}) {
  if (typeof value !== "string") throw httpError(400, "INVALID_INPUT", `${field} must be a string.`);
  const normalized = value.trim();
  if (normalized.length < min || normalized.length > max || (pattern && !pattern.test(normalized))) {
    throw httpError(400, "INVALID_INPUT", `${field} is invalid.`);
  }
  return normalized;
}

export function requireObject(value, field = "body") {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw httpError(400, "INVALID_INPUT", `${field} must be an object.`);
  return value;
}

export function requireDocumentId(value, field = "id") {
  return requireString(value, field, { min: 8, max: 128, pattern: ID_RE });
}

export function parseProfilePatch(body) {
  requireObject(body);
  const allowed = new Set(["displayName", "photoURL", "preferredLanguage"]);
  const patch = {};
  for (const [key, value] of Object.entries(body)) {
    if (!allowed.has(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be changed through this endpoint.`);
    if (key === "displayName") patch[key] = requireString(value, key, { max: 80 });
    if (key === "photoURL") {
      if (value !== null && (typeof value !== "string" || value.length > 2048 || !/^https:\/\//i.test(value))) throw httpError(400, "INVALID_INPUT", "photoURL must be an HTTPS URL or null.");
      patch[key] = value;
    }
    if (key === "preferredLanguage") patch[key] = requireString(value, key, { max: 12, pattern: /^[a-z]{2}(?:-[A-Z]{2})?$/ });
  }
  if (!Object.keys(patch).length) throw httpError(400, "EMPTY_PATCH", "At least one profile field is required.");
  return patch;
}

export function httpError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

export function normalizeEmail(value) {
  const email = requireString(value, "email", { max: 254 }).toLowerCase();
  if (!EMAIL_RE.test(email)) throw httpError(400, "INVALID_INPUT", "email is invalid.");
  return email;
}
