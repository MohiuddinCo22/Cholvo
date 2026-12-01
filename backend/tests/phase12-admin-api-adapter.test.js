// Tests for website/admin-api.js. The REAL script is executed in a vm sandbox with a fake fetch and a fake firebase.
// Firestore access is wired to throw, so any Firestore fallback after an API failure would fail these tests.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import crypto from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

const API_PATH = new URL("../../website/admin-api.js", import.meta.url);
const HTML_PATH = new URL("../../website/admin.html", import.meta.url);
const present = existsSync(API_PATH) && existsSync(HTML_PATH);
const skip = !present && "website/ directory not found next to backend/ (run from the full source tree)";
const source = present ? readFileSync(API_PATH, "utf8") : "";

// SHA-256 of the Merchant/Order method source text in the baseline (uploaded) admin-api.js. They must stay byte-identical.
const BASELINE_METHOD_HASHES = {
  "updateLegacyOrderStatus": "80767353c0e4d10ba11b339ef9443d25e037b333cc66bfcf645d767bd0ccaaab",
  "setMerchantBlocked": "c9b971ae6eb4d97d073608206eafa4bdf3164d964b891a7ee8b2cbd587829cc9",
  "decideMerchantRequest": "02d8884590f0b7d21b9dc172b0d4e54d1212c3c5150241fda6bb341c93ad4c66",
  "reviewMerchantVerification": "0c0ea72180b646f04e62e4b08c97509c89f453faab443d16da773202f3a5716e",
  "dispatchLegacyOrder": "6aa19b6bcffcdf01fff1b6650eb7829d57f46fdfb7d78d68bb73a4a12abf4913"
};
// SHA-256 of every line of the baseline admin.html that calls CholvoAdminApi (Merchant + order flows). All must still be present.
const BASELINE_CALL_LINE_HASHES = [
  "18ccddaec8a7e3f75cf3d1567f6bf863167ce794c67f88361f69cc34ea81afe7",
  "d546ca7367e46df58ac35e91be2ddfebc1fde346805f5a1eff8940d6165e4c09",
  "d997c540aec32c9bcb21541224b1091135e37f4e26e3e9b11aa12b3bb8538139",
  "92350aaee7586ea8a439bc78dbd4a3f8ad09f16f48409a2a599c754fff3f1002",
  "6fb9eb49a2890b573b908ba9505c3ba79669b93e33d87f2724d20f0943c7b925"
];

function load({ base = "https://api.example.test///", signedIn = true, response, fetchError } = {}) {
  const calls = []; let firestoreTouched = 0;
  const sandbox = {
    Headers, URL, JSON, String, Error, Promise, encodeURIComponent, RegExp,
    firebase: { auth: () => ({ currentUser: signedIn ? { getIdToken: async () => "TOKEN-XYZ" } : null }) },
    fetch: async (url, init) => { calls.push({ url, init, headers: Object.fromEntries(init.headers.entries()) }); if (fetchError) throw fetchError; const r = typeof response === "function" ? response(url, init) : (response || { status: 200, body: { ok: true } }); return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => { if (r.body === undefined) throw new Error("no json"); return r.body; } }; }
  };
  Object.defineProperty(sandbox.firebase, "firestore", { get() { firestoreTouched++; throw new Error("FIRESTORE MUST NOT BE USED"); } });
  sandbox.window = sandbox; if (base !== null) sandbox.CHOLVO_API_BASE = base;
  vm.runInNewContext(source, sandbox, { filename: "admin-api.js" });
  return { api: sandbox.CholvoAdminApi, calls, firestoreTouched: () => firestoreTouched };
}
const ID = "legacy-pending-0001";

test("adapter: approve -> POST /verification with Bearer token, JSON body, trimmed base URL", { skip }, async () => {
  const { api, calls } = load(); await api.reviewRiderKyc(ID, "approve");
  assert.equal(calls.length, 1); assert.equal(calls[0].url, `https://api.example.test/api/admin/riders/${ID}/verification`); assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].headers.authorization, "Bearer TOKEN-XYZ"); assert.equal(calls[0].headers["content-type"], "application/json");
  assert.deepEqual(JSON.parse(calls[0].init.body), { decision: "approve" });
});

test("adapter: reject sends the trimmed reason; missing or meaningless reasons never reach the network", { skip }, async () => {
  const { api, calls } = load(); await api.reviewRiderKyc(ID, "reject", "  NID photo is blurry  ");
  assert.deepEqual(JSON.parse(calls[0].init.body), { decision: "reject", reason: "NID photo is blurry" });
  await api.reviewRiderKyc(ID, "reject", "\u099b\u09ac\u09bf \u0985\u09b8\u09cd\u09aa\u09b7\u09cd\u099f");
  for (const bad of [undefined, null, "", "   ", "abc", "....", "!!!!!", "x".repeat(241)]) assert.throws(() => api.reviewRiderKyc(ID, "reject", bad), /specific rejection reason/, JSON.stringify(bad));
  assert.equal(calls.length, 2, "no request for invalid reasons");
  const a = load(); await a.api.reviewRiderKyc(ID, "approve", "ignored reason text"); assert.deepEqual(JSON.parse(a.calls[0].init.body), { decision: "approve" }, "approve never carries a reason");
  assert.throws(() => load().api.reviewRiderKyc(ID, "maybe"), /approve or reject/);
});

test("adapter: every state action -> PATCH /status {action}; convenience methods map to the right action", { skip }, async () => {
  const { api, calls } = load();
  const map = { blockRider: "block", unblockRider: "unblock", activateRider: "activate", deactivateRider: "deactivate", reopenRiderReview: "reopen_review", archiveRider: "archive", restoreRider: "restore" };
  for (const [method, action] of Object.entries(map)) await api[method](ID);
  assert.equal(calls.length, 7);
  Object.values(map).forEach((action, i) => { assert.equal(calls[i].url, `https://api.example.test/api/admin/riders/${ID}/status`); assert.equal(calls[i].init.method, "PATCH"); assert.deepEqual(JSON.parse(calls[i].init.body), { action }); assert.equal(calls[i].headers.authorization, "Bearer TOKEN-XYZ"); });
  assert.throws(() => api.setRiderState(ID, "delete"), /Unsupported rider action/); assert.throws(() => api.setRiderState(ID, undefined), /Unsupported/); assert.equal(calls.length, 7);
  assert.equal(typeof api.deleteRider, "undefined", "there is no hard-delete method");
});

test("adapter: invalid rider ids are rejected before any request", { skip }, () => {
  const { api, calls } = load();
  for (const bad of ["", null, undefined, "short", "has space 123", "a/b/c/d/e/f/g/h", "../../../x", "x".repeat(129), "id;drop table"]) {
    assert.throws(() => api.reviewRiderKyc(bad, "approve"), /Invalid rider ID/, JSON.stringify(bad)); assert.throws(() => api.setRiderState(bad, "block"), /Invalid rider ID/); assert.throws(() => api.blockRider(bad), /Invalid rider ID/);
  }
  assert.equal(calls.length, 0);
});

test("adapter: API failures surface the server's message and NEVER fall back to Firestore (no retry either)", { skip }, async () => {
  const cases = [
    [{ status: 409, body: { ok: false, error: { code: "KYC_NOT_SUBMITTED", message: "server text" } } }, /required KYC documents are missing/],
    [{ status: 409, body: { ok: false, error: { code: "RIDER_BLOCKED", message: "x" } } }, /Unblock the rider first/],
    [{ status: 409, body: { ok: false, error: { code: "RIDER_HAS_ACTIVE_DELIVERY", message: "x" } } }, /active delivery/],
    [{ status: 403, body: { ok: false, error: { code: "ADMIN_ONLY", message: "x" } } }, /Admin permission is required/],
    [{ status: 404, body: { ok: false, error: { code: "RIDER_NOT_FOUND", message: "x" } } }, /Rider was not found/],
    [{ status: 400, body: { ok: false, error: { code: "SOMETHING_NEW", message: "Server says this exact thing." } } }, /Server says this exact thing\./],
    [{ status: 409, body: { ok: false, code: "RIDER_BLOCKED" } }, /Unblock the rider first/],
    [{ status: 500, body: { ok: false } }, /Admin API request failed \(500\)/],
    [{ status: 502, body: undefined }, /Admin API request failed \(502\)/],
    [{ status: 200, body: { ok: false, error: { code: "RIDER_NOT_APPROVED", message: "x" } } }, /Only an approved rider can be activated/]
  ];
  for (const [response, re] of cases) {
    const t = load({ response }); await assert.rejects(t.api.setRiderState(ID, "activate"), re, JSON.stringify(response)); assert.equal(t.calls.length, 1, "exactly one request, no retry"); assert.equal(t.firestoreTouched(), 0, "no Firestore fallback");
    const u = load({ response }); await assert.rejects(u.api.reviewRiderKyc(ID, "approve"), re); assert.equal(u.firestoreTouched(), 0);
  }
  const net = load({ fetchError: new TypeError("Failed to fetch") });
  await assert.rejects(net.api.blockRider(ID), /Failed to fetch/); assert.equal(net.calls.length, 1); assert.equal(net.firestoreTouched(), 0);
});

test("adapter: fails closed without sign-in or without CHOLVO_API_BASE; sends nothing", { skip }, async () => {
  const a = load({ signedIn: false }); await assert.rejects(a.api.blockRider(ID), /sign in again/i); assert.equal(a.calls.length, 0);
  const b = load({ base: null }); await assert.rejects(b.api.blockRider(ID), /Admin API is not configured/); assert.equal(b.calls.length, 0);
  const c = load({ base: "   " }); await assert.rejects(c.api.reviewRiderKyc(ID, "approve"), /not configured/); assert.equal(c.calls.length, 0);
});

test("adapter: the file contains no Firestore code at all (no fallback path can exist)", { skip }, () => {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""); // comments may (and do) say "no Firestore fallback"
  assert.equal(/firestore|\.collection\(|\.doc\(|runTransaction|writeBatch/i.test(code), false);
  assert.ok(/no Firestore fallback/i.test(source), "the intent is documented in a comment");
});

test("Merchant and order methods are BYTE-IDENTICAL to the uploaded baseline", { skip }, () => {
  for (const [name, hash] of Object.entries(BASELINE_METHOD_HASHES)) {
    const m = new RegExp(`^    ${name}: function[\\s\\S]*?\\n    \\}`, "m").exec(source); assert.ok(m, `${name} still present`);
    assert.equal(crypto.createHash("sha256").update(m[0]).digest("hex"), hash, `${name} changed`);
  }
});

test("Merchant methods still behave as before (request shape)", { skip }, async () => {
  const { api, calls } = load();
  await api.setMerchantBlocked("merchant-id-0001", true); assert.equal(calls[0].url, "https://api.example.test/api/admin/merchants/merchant-id-0001/status"); assert.equal(calls[0].init.method, "PATCH"); assert.deepEqual(JSON.parse(calls[0].init.body), { blocked: true });
  await api.decideMerchantRequest("request-id-0001", "approve", "uid-1"); assert.deepEqual(JSON.parse(calls[1].init.body), { decision: "approve", merchantUid: "uid-1" });
  await api.reviewMerchantVerification("merchant-id-0001", "approve"); assert.equal(calls[2].url, "https://api.example.test/api/admin/merchants/merchant-id-0001/verification");
  await api.updateLegacyOrderStatus("CHV-ABC234", "Picked Up"); assert.equal(calls[3].init.method, "PATCH");
  await api.dispatchLegacyOrder("CHV-ABC234", "rider-id-00001", "key-0001"); assert.equal(calls[4].headers["idempotency-key"], "key-0001");
  assert.throws(() => api.setMerchantBlocked("x", true), /Invalid merchant ID/);
});

test("admin.html still contains every Merchant/order CholvoAdminApi call line from the baseline, unchanged", { skip }, () => {
  const lines = readFileSync(HTML_PATH, "utf8").split("\n").map(l => crypto.createHash("sha256").update(l).digest("hex"));
  for (const h of BASELINE_CALL_LINE_HASHES) assert.ok(lines.includes(h), `baseline call line ${h.slice(0, 12)} is missing or changed`);
});
