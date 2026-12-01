import { getGoogleAccessToken } from "./google-oauth.js";

const IDENTITY_TOOLKIT = "https://identitytoolkit.googleapis.com/v1";
const FIRESTORE = "https://firestore.googleapis.com/v1";

function projectId(env) {
  const id = env.FIREBASE_PROJECT_ID;
  if (!id || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(id)) {
    throw new Error("FIREBASE_PROJECT_ID is missing or invalid.");
  }
  return id;
}

export async function lookupFirebaseUser(uid, env, fetchImpl = fetch, accessTokenProvider = getGoogleAccessToken) {
  const id = projectId(env);
  const serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON || "{}");
  if (serviceAccount.project_id && serviceAccount.project_id !== id) throw new Error("Service account project does not match FIREBASE_PROJECT_ID.");
  const token = await accessTokenProvider(env, fetchImpl);
  const data = await (async () => {
    const response = await fetchImpl(`${IDENTITY_TOOLKIT}/projects/${id}/accounts:lookup`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ localId: [uid] })
    });
    if (!response.ok) throw new Error(`Trusted Firebase lookup failed (${response.status}).`);
    return response.json();
  })();
  const user = data.users?.find(item => item.localId === uid);
  if (!user) return null;
  return {
    uid: user.localId,
    disabled: user.disabled === true,
    validSince: user.validSince ? Number(user.validSince) : null,
    email: typeof user.email === "string" ? user.email : null,
    emailVerified: user.emailVerified === true,
    customClaims: parseCustomClaims(user.customAttributes)
  };
}

function parseCustomClaims(raw) {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}

function firestoreValue(value) {
  if (!value || typeof value !== "object") return value;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(firestoreValue);
  if ("mapValue" in value) return Object.fromEntries(Object.entries(value.mapValue.fields || {}).map(([k,v]) => [k, firestoreValue(v)]));
  if ("timestampValue" in value) return value.timestampValue;
  return null;
}

function decodeDocument(doc) {
  if (!doc) return null;
  return Object.fromEntries(Object.entries(doc.fields || {}).map(([k,v]) => [k, firestoreValue(v)]));
}

export async function getAdminMembership(uid, env, fetchImpl = fetch, accessTokenProvider = getGoogleAccessToken) {
  const id = projectId(env);
  const url = `${FIRESTORE}/projects/${id}/databases/(default)/documents/adminMemberships/${encodeURIComponent(uid)}`;
  const token = await accessTokenProvider(env, fetchImpl);
  const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 404) return null;
  if (!response.ok) {
    const err = new Error(`Admin membership lookup failed (${response.status}).`);
    err.status = response.status;
    throw err;
  }
  return decodeDocument(await response.json());
}

const ADMIN_ROLES = new Set(["super_admin", "admin", "operations", "finance", "support"]);

export async function resolveTrustedIdentity({ tokenPayload, env, fetchImpl = fetch, accessTokenProvider = getGoogleAccessToken }) {
  const account = await lookupFirebaseUser(tokenPayload.sub, env, fetchImpl, accessTokenProvider);
  if (!account) return { error: "ACCOUNT_NOT_FOUND" };
  if (account.disabled) return { error: "ACCOUNT_DISABLED" };

  const authTime = Number(tokenPayload.auth_time);
  if (!Number.isFinite(authTime)) return { error: "INVALID_AUTH_TIME" };
  if (account.validSince !== null && authTime < account.validSince) return { error: "TOKEN_REVOKED" };

  const claims = account.customClaims;
  const tokenRole = typeof tokenPayload.role === "string" ? tokenPayload.role : null;
  const accountRole = typeof claims.role === "string" ? claims.role : tokenRole;
  const isAdminClaim = ADMIN_ROLES.has(accountRole);

  if (!isAdminClaim) {
    return {
      user: {
        uid: account.uid,
        email: account.email,
        emailVerified: account.emailVerified,
        role: accountRole || "customer",
        permissions: [],
        scopes: {}
      }
    };
  }

  const membership = await getAdminMembership(account.uid, env, fetchImpl, accessTokenProvider);
  if (!membership || membership.active !== true || membership.role !== accountRole) {
    return { error: "ADMIN_MEMBERSHIP_REQUIRED" };
  }
  if (!ADMIN_ROLES.has(membership.role)) return { error: "INVALID_ADMIN_ROLE" };
  if (membership.role === "super_admin" && membership.superAdminApproved !== true) {
    return { error: "SUPER_ADMIN_APPROVAL_REQUIRED" };
  }

  return {
    user: {
      uid: account.uid,
      email: account.email,
      emailVerified: account.emailVerified,
      role: membership.role,
      permissions: Array.isArray(membership.permissions) ? membership.permissions.filter(x => typeof x === "string") : [],
      scopes: membership.scopes && typeof membership.scopes === "object" ? membership.scopes : {}
    }
  };
}
