import { authenticate } from "../auth.js";
import { errorJson, json, preflight, withCors } from "../http.js";

export async function readJson(request) {
  try { return await request.json(); }
  catch { const error = new Error("Request body must be valid JSON."); error.status = 400; error.code = "INVALID_JSON"; throw error; }
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
}

export async function requestHash(value) {
  const bytes = new TextEncoder().encode(canonical(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}

export async function withUser(context, callback) {
  const { request, env } = context;
  if (request.method === "OPTIONS") return preflight(request, env);
  const auth = await authenticate(request, env);
  if (!auth.user) return withCors(auth.response || errorJson("UNAUTHENTICATED", "Authentication required.", 401), request, env);
  try {
    const result = await callback(auth.user);
    const status = result && Number.isInteger(result.status) && Object.hasOwn(result, "body") ? result.status : 200;
    const body = result && Number.isInteger(result.status) && Object.hasOwn(result, "body") ? result.body : result;
    return withCors(json(body, status, env), request, env);
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 500;
    const code = typeof error.code === "string" ? error.code : "INTERNAL_ERROR";
    if (status >= 500) {
      // Staging diagnostics: log safe error metadata only; never log request headers,
      // Firebase tokens, service-account data, or request bodies.
      console.error("[CHOLVO_API_ERROR]", {
        method: request.method,
        path: new URL(request.url).pathname,
        status,
        code,
        name: typeof error.name === "string" ? error.name : "Error",
        message: typeof error.message === "string" ? error.message : "Unknown error"
      });
    }
    const message = status >= 500 ? "The request could not be completed." : error.message;
    return withCors(errorJson(code, message, status, env), request, env);
  }
}

/** Phase 11: validated Idempotency-Key + canonical request hash. A malformed key is a 400, never a 500. */
export async function idempotencyFrom(request, body) {
  const key = request.headers.get("Idempotency-Key");
  if (typeof key !== "string" || key.length < 8 || key.length > 200 || !/^[\x21-\x7E]+$/.test(key)) {
    const error = new Error("A printable Idempotency-Key header of 8 to 200 characters is required."); error.status = 400; error.code = "IDEMPOTENCY_REQUIRED"; throw error;
  }
  return { key, requestHash: await requestHash(body) };
}
