const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/cloud-platform";
let cached = null;
let cachedUntil = 0;
let cachedIdentity = null;

function decodeServiceAccount(raw) {
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is required.");
  let value;
  try { value = JSON.parse(raw); } catch { throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must be valid JSON."); }
  if (!value.client_email || !value.private_key || !value.project_id) throw new Error("Service account JSON is missing required fields.");
  value.private_key = value.private_key.replace(/\\n/g, "\n");
  return value;
}

function base64url(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function pemToDer(pem) {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const binary = atob(body);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

export async function getGoogleAccessToken(env, fetchImpl = fetch, now = () => Date.now()) {
  const account = decodeServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const identity = `${account.client_email}:${account.private_key_id || account.project_id}`;
  if (cached && cachedIdentity === identity && cachedUntil > now() + 60_000) return cached;

  const issuedAt = Math.floor(now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(JSON.stringify({ iss: account.client_email, sub: account.client_email, aud: TOKEN_URL, scope: SCOPE, iat: issuedAt, exp: issuedAt + 3600 }));
  const unsigned = `${header}.${claims}`;
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(account.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const assertion = `${unsigned}.${base64url(signature)}`;

  const response = await fetchImpl(TOKEN_URL, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion })
  });
  if (!response.ok) throw new Error(`Google OAuth token exchange failed (${response.status}).`);
  const body = await response.json();
  if (!body.access_token || !Number.isFinite(body.expires_in)) throw new Error("Google OAuth returned an invalid token response.");
  cached = body.access_token;
  cachedIdentity = identity;
  cachedUntil = now() + body.expires_in * 1000;
  return cached;
}

export function resetGoogleTokenCacheForTests() { cached = null; cachedUntil = 0; cachedIdentity = null; }
