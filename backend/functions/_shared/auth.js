import { createRemoteJWKSet, jwtVerify } from "jose";
import { errorJson } from "./http.js";
import { resolveTrustedIdentity } from "./identity/firebase-admin-identity.js";
import { requireRole, requirePermission } from "./authorization.js";

const GOOGLE_SECURE_TOKEN_KEYS = new URL(
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
);
const jwks = createRemoteJWKSet(GOOGLE_SECURE_TOKEN_KEYS);

function authError(code, message, status = 401) {
  return { response: errorJson(code, message, status) };
}

export async function authenticate(request, env, options = {}) {
  const projectId = env.FIREBASE_PROJECT_ID;
  if (!projectId) return authError("SERVER_MISCONFIGURED", "Authentication is not configured.", 500);

  const match = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!match) return authError("UNAUTHENTICATED", "A Firebase ID token is required.");

  try {
    const { payload } = await jwtVerify(match[1], jwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ["RS256"]
    });
    if (typeof payload.sub !== "string" || payload.sub.length < 1 || payload.sub.length > 128) {
      return authError("INVALID_TOKEN", "The token subject is invalid.");
    }
    if (typeof payload.auth_time !== "number" || payload.auth_time > Math.floor(Date.now()/1000) + 60) {
      return authError("INVALID_TOKEN", "The token authentication time is invalid.");
    }

    const result = await (options.resolveIdentity || resolveTrustedIdentity)({
      tokenPayload: payload,
      env,
      fetchImpl: options.fetchImpl || fetch
    });
    if (result.error) {
      const disabled = result.error === "ACCOUNT_DISABLED";
      const revoked = result.error === "TOKEN_REVOKED";
      return authError(result.error, disabled ? "This account is disabled." :
        revoked ? "The session has been revoked. Sign in again." :
        result.error === "ADMIN_MEMBERSHIP_REQUIRED" ? "Active admin membership is required." :
        "The account identity could not be verified.", disabled || revoked ? 401 : 403);
    }
    return { user: result.user };
  } catch (error) {
    // Invalid, expired or forged credentials are client errors, not upstream outages.
    // Network/JWKS availability failures remain 503 so clients can retry safely.
    const tokenRejected = new Set([
      "ERR_JWT_EXPIRED",
      "ERR_JWT_CLAIM_VALIDATION_FAILED",
      "ERR_JWT_INVALID",
      "ERR_JWS_INVALID",
      "ERR_JWS_SIGNATURE_VERIFICATION_FAILED",
      "ERR_JWKS_NO_MATCHING_KEY",
      "ERR_JWKS_MULTIPLE_MATCHING_KEYS",
      "ERR_JOSE_ALG_NOT_ALLOWED"
    ]).has(error?.code);
    if (tokenRejected) return authError("INVALID_TOKEN", "The Firebase ID token is invalid or expired.", 401);
    // Never expose upstream details, credentials, or token material.
    return authError("IDENTITY_CHECK_FAILED", "The account identity could not be verified.", 503);
  }
}

export { requireRole, requirePermission };
