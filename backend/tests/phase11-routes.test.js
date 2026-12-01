// Route-level security tests. `jose` is not installed in this sandbox (no network). If it is missing, a stub is registered ONLY so the
// route modules can be imported; the stub is never reached by these tests because every request here has no Bearer token and is
// rejected by authenticate() before any JWT verification. Real JWT verification is therefore NOT exercised by this file.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import * as nodeModule from "node:module"; // namespace import: registerHooks only exists on Node 22.15+/23.5+
import { join } from "node:path";

let joseStubbed = false; let cannotLoadRoutes = null;
try { await import("jose"); } catch {
  if (typeof nodeModule.registerHooks === "function") {
    nodeModule.registerHooks({ resolve(specifier, context, next) {
      if (specifier === "jose") return { url: "data:text/javascript,export const createRemoteJWKSet=()=>()=>{};export const jwtVerify=async()=>{throw new Error('stub')};", shortCircuit: true };
      return next(specifier, context);
    } });
    joseStubbed = true;
  } else cannotLoadRoutes = "jose is not installed and this Node has no module.registerHooks (needs 22.15+/23.5+); run `npm ci` or use a newer Node";
}
const { idempotencyFrom } = cannotLoadRoutes ? {} : await import("../functions/_shared/phase7/handler.js");
const env = { FIREBASE_PROJECT_ID: "cholvo-test", ALLOWED_ORIGINS: "https://app.example.test" };
const ROOT = new URL("../functions/api/", import.meta.url).pathname;
const walk = d => readdirSync(d).flatMap(n => statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]);
const NEW_ROUTES = ["legacy/parcels.js", "legacy/food-orders.js", "legacy/food-orders/[foodOrderId]/cancel.js", "legacy/food-orders/[foodOrderId]/decision.js", "deliveries/[deliveryId]/stage.js", "riders/me/index.js", "riders/me/wallet.js", "riders/me/wallet/transactions.js", "admin/wallets.js", "deliveries/dispatch.js", "admin/legacy-orders/[trackingNumber]/status.js", "admin/merchants/[merchantId]/status.js", "admin/merchants/[merchantId]/verification.js", "admin/merchant-requests/[requestId]/decision.js", "admin/riders/[riderUid]/verification.js", "admin/riders/[riderUid]/status.js"];

for (const rel of NEW_ROUTES) {
  test(`route ${rel}: every method without a Bearer token is 401 (jose stubbed: ${joseStubbed})`, { skip: cannotLoadRoutes || false }, async () => {
    const mod = await import(join(ROOT, rel));
    const methods = Object.keys(mod).filter(k => /^onRequest(Get|Post|Put|Patch)$/.test(k));
    assert.ok(methods.length >= 1);
    for (const m of methods) {
      const res = await mod[m]({ request: new Request("https://x.test/api", { method: m.slice(9).toUpperCase(), body: m === "onRequestGet" ? undefined : "{}", headers: { "Content-Type": "application/json" } }), env, params: { deliveryId: "d", foodOrderId: "f" } });
      assert.equal(res.status, 401, `${rel} ${m}`);
      assert.equal((await res.json()).ok, false);
    }
  });
  test(`route ${rel}: CORS preflight from an unlisted origin is refused`, { skip: cannotLoadRoutes || false }, async () => {
    const mod = await import(join(ROOT, rel));
    const res = await mod.onRequestOptions({ request: new Request("https://x.test/api", { method: "OPTIONS", headers: { Origin: "https://evil.example" } }), env, params: {} });
    assert.equal(res.status, 403);
  });
}

test("every route file under api/ reaches its handlers only through withUser/authenticate (no unauthenticated handler)", () => {
  const offenders = [];
  for (const file of walk(ROOT).filter(f => f.endsWith(".js"))) {
    const src = readFileSync(file, "utf8");
    if (/api\/health\.js$/.test(file)) continue;                       // public health probe by design
    if (!/withUser|authenticate\(/.test(src)) offenders.push(file.replace(ROOT, ""));
  }
  assert.deepEqual(offenders, []);
});

test("idempotencyFrom: accepts a valid key; 400 (not 500) for missing, short, long or non-printable keys", { skip: cannotLoadRoutes || false }, async () => {
  const req = k => new Request("https://x.test", { method: "POST", headers: k == null ? {} : { "Idempotency-Key": k } });
  const ok = await idempotencyFrom(req("abcdefgh-1234"), { a: 1, b: [1, 2] });
  assert.match(ok.requestHash, /^[a-f0-9]{64}$/); assert.equal(ok.key, "abcdefgh-1234");
  assert.equal((await idempotencyFrom(req("abcdefgh-1234"), { b: [1, 2], a: 1 })).requestHash, ok.requestHash, "hash is key-order independent");
  assert.notEqual((await idempotencyFrom(req("abcdefgh-1234"), { a: 2, b: [1, 2] })).requestHash, ok.requestHash);
  for (const bad of [null, "short", "x".repeat(201), "has space in it", "tab\tkey-12345"]) await assert.rejects(idempotencyFrom(req(bad), {}), e => e.status === 400 && e.code === "IDEMPOTENCY_REQUIRED", String(bad));
});

test("dispatch route source: forbids unknown fields and requires an idempotency key before calling the service", () => {
  const src = readFileSync(join(ROOT, "deliveries/dispatch.js"), "utf8");
  assert.match(src, /idempotencyFrom\(context\.request, body\)/); assert.match(src, /merchantOrderId", "trackingNumber", "riderUid"/);
  assert.ok(src.indexOf("idempotencyFrom") < src.indexOf("dispatchDelivery(context"));
});
