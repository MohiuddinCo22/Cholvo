// Behavioural test of the patched website function with a STUBBED global fetch. No real Google/Firebase endpoint is contacted.
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { decodeFields } from "../functions/_shared/firestore/values.js";
import { onRequestPost } from "../patches/website/functions/api/create-rider.js";

const pem = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
const env = { FIREBASE_SA_TEST: JSON.stringify({ project_id: "stub-project", client_email: "sa@stub.test", private_key: pem }) };
const req = body => new Request("http://localhost/api/create-rider", { method: "POST", body: JSON.stringify(body) });
const good = { idToken: "admin-token", name: "New Rider", phone: "01700000042", password: "secret12", vehicleType: "Bike", vehicleNumber: "CTG-1" };

function stub({ adminOk = true, firestoreWriteOk = true, accountError = null } = {}) {
  const calls = []; const real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    url = String(url); calls.push({ url, method: init.method || "GET", body: init.body });
    const ok = (b, s = 200) => new Response(JSON.stringify(b), { status: s });
    if (url.startsWith("https://oauth2.googleapis.com/")) return ok({ access_token: "t" });
    if (url.includes("/documents/riders?pageSize=1")) return adminOk ? ok({}) : ok({ error: {} }, 403);
    if (url.endsWith("/accounts:delete")) return ok({});
    if (url.endsWith("/accounts")) return accountError ? ok({ error: { message: accountError } }, 400) : ok({ localId: "uid-new-0001" });
    if (url.includes("/documents/riders/uid-new-0001")) return firestoreWriteOk ? ok({}) : ok({ error: {} }, 500);
    throw new Error(`unexpected fetch ${url}`);
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}

test("create-rider: creates a PENDING rider, create-only, never APPROVED, and says so in the response", async () => {
  const s = stub(); try {
    const res = await onRequestPost({ request: req(good), env }); const json = await res.json();
    assert.equal(res.status, 200); assert.equal(json.ok, true); assert.equal(json.status, "pending_verification"); assert.equal(json.uid, "uid-new-0001");
    const write = s.calls.find(c => c.method === "PATCH"); assert.match(write.url, /currentDocument\.exists=false/);
    const doc = decodeFields(JSON.parse(write.body).fields);
    assert.equal(doc.approvalStatus, "PENDING"); assert.equal(doc.status, "pending_verification"); assert.equal(doc.verification.status, "not_submitted"); assert.equal(doc.authUid, "uid-new-0001"); assert.equal(doc.vehicleType, "motorcycle");
    assert.equal(JSON.stringify(doc).includes("APPROVED"), false);
    assert.equal(JSON.parse(write.body).fields.createdAt.timestampValue.length > 10, true);
  } finally { s.restore(); }
});

test("create-rider: non-admin is refused before any login is created", async () => {
  const s = stub({ adminOk: false }); try {
    const res = await onRequestPost({ request: req(good), env }); assert.equal(res.status, 403);
    assert.equal(s.calls.some(c => c.url.endsWith("/accounts")), false);
  } finally { s.restore(); }
});

test("create-rider: if the rider document write fails the new login is deleted (existing behaviour preserved)", async () => {
  const s = stub({ firestoreWriteOk: false }); try {
    const res = await onRequestPost({ request: req(good), env }); assert.equal(res.status, 502);
    assert.ok(s.calls.some(c => c.url.endsWith("/accounts:delete")));
  } finally { s.restore(); }
});

test("create-rider: input validation and duplicate login behave as before", async () => {
  for (const bad of [{ ...good, phone: "123" }, { ...good, name: "" }, { ...good, idToken: "" }]) { const s = stub(); try { assert.equal((await onRequestPost({ request: req(bad), env })).status, 400); } finally { s.restore(); } }
  let s = stub(); try { assert.equal((await onRequestPost({ request: req({ ...good, password: "123" }), env })).status, 400); } finally { s.restore(); }
  s = stub({ accountError: "EMAIL_EXISTS" }); try { assert.equal((await onRequestPost({ request: req(good), env })).status, 409); } finally { s.restore(); }
  s = stub(); try { assert.equal((await onRequestPost({ request: req(good), env: {} })).status, 503); } finally { s.restore(); }
});
