import test from "node:test";
import assert from "node:assert/strict";
import { resolveTrustedIdentity } from "../functions/_shared/identity/firebase-admin-identity.js";
import { requireRole, requirePermission } from "../functions/_shared/authorization.js";

const env = { FIREBASE_PROJECT_ID: "cholvo-staging", FIREBASE_SERVICE_ACCOUNT_JSON: "{}" };

test("customer identity defaults to customer when no privileged role exists", async () => {
  const result = await resolveTrustedIdentity({
    tokenPayload: { sub: "u1", auth_time: 100 },
    env,
    accessTokenProvider: async () => "fake",
    fetchImpl: async () => Response.json({ users: [{ localId: "u1" }] })
  });
  assert.equal(result.user.role, "customer");
  assert.deepEqual(result.user.permissions, []);
});

test("disabled accounts are rejected", async () => {
  const result = await resolveTrustedIdentity({
    tokenPayload: { sub: "u1", auth_time: 100 },
    env,
    accessTokenProvider: async () => "fake",
    fetchImpl: async url => {
      if (String(url).includes("accounts:lookup")) return Response.json({ users: [{ localId: "u1", disabled: true }] });
      throw new Error("unexpected request");
    }
  });
  assert.equal(result.error, "ACCOUNT_DISABLED");
});

test("revoked sessions are rejected using validSince", async () => {
  const result = await resolveTrustedIdentity({
    tokenPayload: { sub: "u1", auth_time: 100 },
    env,
    accessTokenProvider: async () => "fake",
    fetchImpl: async url => Response.json({ users: [{ localId: "u1", validSince: "101" }] })
  });
  assert.equal(result.error, "TOKEN_REVOKED");
});

test("admin claim without active membership is denied", async () => {
  const result = await resolveTrustedIdentity({
    tokenPayload: { sub: "a1", auth_time: 100, role: "admin" },
    env: { ...env, FIREBASE_SERVICE_ACCOUNT_JSON: '{"client_email":"x","private_key":"x","project_id":"cholvo-staging"}' },
    accessTokenProvider: async () => "fake",
    fetchImpl: async (url, init) => {
      if (String(url).includes("accounts:lookup")) return Response.json({ users: [{ localId: "a1", customAttributes: '{"role":"admin"}' }] });
      if (String(url).includes("oauth2.googleapis.com")) return Response.json({ access_token: "fake", expires_in: 3600 });
      if (String(url).includes("firestore.googleapis.com")) return new Response(null, { status: 404 });
      throw new Error("unexpected URL");
    }
  });
  assert.equal(result.error, "ADMIN_MEMBERSHIP_REQUIRED");
});

test("RBAC helpers require exact roles and permissions", () => {
  const user = { role: "merchant_staff", permissions: ["order.read"] };
  assert.equal(requireRole(user, ["merchant_staff"]), true);
  assert.equal(requireRole(user, ["admin"]), false);
  assert.equal(requirePermission(user, "order.read"), true);
  assert.equal(requirePermission(user, "order.cancel"), false);
});
