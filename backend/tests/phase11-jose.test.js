// REAL `jose` verification tests for functions/_shared/auth.js authenticate().
//   * Tokens and the JWKS are built with node:crypto (not with jose), so the code under test is verified by an independent implementation.
//   * jwtVerify and createRemoteJWKSet are the REAL jose functions. Only the network is replaced: global fetch serves our JWKS for
//     the Google securetoken URL and throws for anything else.
//   * resolveIdentity is injected (the Identity Toolkit / Firestore membership lookup is covered elsewhere).
// If `jose` is not installed the jose-dependent block is SKIPPED with an explicit reason and is NOT counted as passed.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

let joseAvailable = true;
try { await import("jose"); } catch { joseAvailable = false; }

const PROJECT = "cholvo-jwt-test"; const KID = "test-key-1";
const GOOGLE_JWKS_PREFIX = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const b64u = v => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const now = () => Math.floor(Date.now() / 1000);
const good = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const stranger = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...good.publicKey.export({ format: "jwk" }), kid: KID, alg: "RS256", use: "sig" };

const claims = (o = {}) => ({ iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: "user-uid-0001", email: "u@example.test", auth_time: now() - 10, iat: now() - 10, exp: now() + 3600, ...o });
function signRS256(header, payload, privateKey = good.privateKey) {
  const data = `${b64u({ alg: "RS256", typ: "JWT", kid: KID, ...header })}.${b64u(payload)}`;
  return `${data}.${crypto.sign("RSA-SHA256", Buffer.from(data), privateKey).toString("base64url")}`;
}
const goodToken = (o, h) => signRS256(h || {}, claims(o));

// ------------------------------------------------------------------ always runs: validates the test's own crypto (no jose needed)
test("test fixtures: token/JWKS builder is itself correct (verified with node:crypto, independent of jose)", () => {
  const token = goodToken(); const [h, p, s] = token.split(".");
  assert.equal(crypto.verify("RSA-SHA256", Buffer.from(`${h}.${p}`), good.publicKey, Buffer.from(s, "base64url")), true);
  assert.equal(crypto.verify("RSA-SHA256", Buffer.from(`${h}.${p}`), stranger.publicKey, Buffer.from(s, "base64url")), false);
  const rebuilt = crypto.createPublicKey({ key: jwk, format: "jwk" });
  assert.equal(crypto.verify("RSA-SHA256", Buffer.from(`${h}.${p}`), rebuilt, Buffer.from(s, "base64url")), true, "the JWKS entry is a usable public key for the signing key");
  assert.equal(JSON.parse(Buffer.from(h, "base64url")).kid, KID); assert.equal(JSON.parse(Buffer.from(p, "base64url")).aud, PROJECT);
  assert.equal(token.split(".").length, 3);
});

// ------------------------------------------------------------------ real jose
test("authenticate() with REAL jose", { skip: joseAvailable ? false : "jose is not installed in this environment (run `npm ci`); these tests did NOT run" }, async t => {
  const realFetch = globalThis.fetch; let jwksRequests = 0;
  globalThis.fetch = async (input) => {
    const url = String(input?.href ?? input?.url ?? input);
    if (url.startsWith(GOOGLE_JWKS_PREFIX)) { jwksRequests++; return new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { "content-type": "application/json", "cache-control": "max-age=3600" } }); }
    throw new Error(`unexpected network call in test: ${url}`);
  };
  t.after(() => { globalThis.fetch = realFetch; });
  const { authenticate } = await import("../functions/_shared/auth.js");
  const env = { FIREBASE_PROJECT_ID: PROJECT };

  let identityCalls = [];
  const resolveIdentity = async ({ tokenPayload }) => { identityCalls.push(tokenPayload); return { user: { uid: tokenPayload.sub, role: "customer", email: tokenPayload.email, permissions: [] } }; };
  const run = async (token, { identity = resolveIdentity, environment = env, header } = {}) => {
    identityCalls = [];
    const headers = token == null ? {} : { Authorization: header ?? `Bearer ${token}` };
    return authenticate(new Request("https://x.test/api/me", { headers }), environment, { resolveIdentity: identity });
  };
  const body = async r => (await r.response.json());

  await t.test("a valid Firebase-style RS256 token authenticates; identity lookup receives the VERIFIED payload; JWKS fetched via real createRemoteJWKSet", async () => {
    const r = await run(goodToken());
    assert.equal(r.response, undefined); assert.equal(r.user.uid, "user-uid-0001");
    assert.equal(identityCalls.length, 1); assert.equal(identityCalls[0].aud, PROJECT); assert.equal(identityCalls[0].iss, `https://securetoken.google.com/${PROJECT}`);
    assert.ok(jwksRequests >= 1, "the key set must have come from the (stubbed) Google endpoint");
  });

  const forged = [
    ["expired token", () => goodToken({ exp: now() - 120 })],
    ["wrong issuer", () => goodToken({ iss: "https://securetoken.google.com/some-other-project" })],
    ["wrong audience", () => goodToken({ aud: "some-other-project" })],
    ["token from another project (iss+aud)", () => goodToken({ iss: "https://securetoken.google.com/other", aud: "other" })],
    ["signed by a key that is not in the JWKS (same kid)", () => signRS256({}, claims(), stranger.privateKey)],
    ["valid signature but unknown kid", () => signRS256({ kid: "does-not-exist" }, claims())],
    ["payload tampered after signing", () => { const [h, , s] = goodToken().split("."); return `${h}.${b64u(claims({ sub: "admin-uid-9999" }))}.${s}`; }],
    ["alg:none (unsigned)", () => `${b64u({ alg: "none", typ: "JWT", kid: KID })}.${b64u(claims())}.`],
    ["HS256 key-confusion (HMAC with the public key)", () => { const data = `${b64u({ alg: "HS256", typ: "JWT", kid: KID })}.${b64u(claims())}`; return `${data}.${crypto.createHmac("sha256", good.publicKey.export({ type: "spki", format: "pem" })).update(data).digest("base64url")}`; }],
    ["not-before in the future", () => goodToken({ nbf: now() + 3600 })],
    ["malformed: two segments", () => "abc.def"],
    ["malformed: garbage", () => "not-a-jwt"],
    ["malformed: empty bearer value", () => ""]
  ];
  for (const [name, make] of forged) {
    await t.test(`rejects: ${name} (never authenticates, never reaches identity lookup)`, async () => {
      const token = make(); const r = await run(token, { header: token === "" ? "Bearer " : undefined });
      assert.equal(r.user, undefined, "no user may be returned"); assert.ok(r.response, "an error response is required");
      assert.ok(r.response.status >= 400, `status ${r.response.status}`);
      assert.equal(identityCalls.length, 0, "identity/Firestore lookups must not run before the signature is verified");
    });
  }

  await t.test("claims enforced after verification: auth_time in the future, missing auth_time, missing/oversized sub -> 401 INVALID_TOKEN", async () => {
    for (const o of [{ auth_time: now() + 3600 }, { auth_time: undefined }, { sub: undefined }, { sub: "x".repeat(129) }, { sub: "" }]) {
      const r = await run(goodToken(o)); assert.equal(r.response.status, 401, JSON.stringify(o)); assert.equal((await body(r)).error.code, "INVALID_TOKEN"); assert.equal(identityCalls.length, 0);
    }
  });

  await t.test("missing / non-Bearer Authorization -> 401 UNAUTHENTICATED", async () => {
    for (const r of [await run(null), await run(goodToken(), { header: `Basic ${goodToken()}` }), await run(goodToken(), { header: goodToken() })]) { assert.equal(r.response.status, 401); assert.equal((await body(r)).error.code, "UNAUTHENTICATED"); }
  });

  await t.test("server without FIREBASE_PROJECT_ID fails closed (500, no authentication)", async () => {
    const r = await run(goodToken(), { environment: {} }); assert.equal(r.response.status, 500); assert.equal(r.user, undefined); assert.equal((await body(r)).error.code, "SERVER_MISCONFIGURED");
  });

  await t.test("identity-resolution errors map to the documented statuses", async () => {
    const expect = { ACCOUNT_DISABLED: 401, TOKEN_REVOKED: 401, ADMIN_MEMBERSHIP_REQUIRED: 403, SOMETHING_ELSE: 403 };
    for (const [error, status] of Object.entries(expect)) { const r = await run(goodToken(), { identity: async () => ({ error }) }); assert.equal(r.response.status, status, error); assert.equal(r.user, undefined); assert.equal((await body(r)).error.code, error); }
  });

  await t.test("an exception in identity resolution is a 503 that leaks neither the message nor the token", async () => {
    const token = goodToken(); const r = await run(token, { identity: async () => { throw new Error("SECRET-UPSTREAM-DETAIL"); } });
    assert.equal(r.response.status, 503); const text = JSON.stringify(await body(r)); assert.equal(text.includes("SECRET-UPSTREAM-DETAIL"), false); assert.equal(text.includes(token), false);
  });

  // KNOWN DEFECT DOCUMENTED, NOT SILENTLY CHANGED: authenticate() currently maps EVERY jwtVerify failure (expired, forged, wrong audience...)
  // to 503 IDENTITY_CHECK_FAILED. Clients and uptime monitors treat 503 as "retry / outage", but these are client errors (401).
  // Reported as a remaining task; marked `todo` so it is visible in the report without failing the suite.
  await t.test("TODO (known defect): an expired or forged token should answer 401, not 503", { todo: "authenticate() returns 503 for all verification failures" }, async () => {
    for (const make of [() => goodToken({ exp: now() - 120 }), () => signRS256({}, claims(), stranger.privateKey)]) { const r = await run(make()); assert.equal(r.response.status, 401); }
  });
});
