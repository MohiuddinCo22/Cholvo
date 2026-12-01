import test from "node:test";
import assert from "node:assert/strict";
import { encodeValue, decodeValue, encodeFields, decodeDocument } from "../functions/_shared/firestore/values.js";
import { FirestoreRestClient, normalizeDocumentPath } from "../functions/_shared/firestore/client.js";
import { FirestoreRepository } from "../functions/_shared/firestore/repository.js";
import { runTransaction } from "../functions/_shared/firestore/transaction.js";
import { runIdempotent } from "../functions/_shared/firestore/idempotency.js";
import { createAuditEvent, redactAuditMetadata } from "../functions/_shared/audit.js";
import { FirestoreApiError, toPublicDatabaseError } from "../functions/_shared/firestore/errors.js";

const env = { FIREBASE_PROJECT_ID: "cholvo-staging" };
const provider = async () => "test-access-token";

test("Firestore values encode and decode nested data", () => {
  const input = { title: "Tea", active: true, count: 2, price: 12.5, tags: ["a", "b"], meta: { source: "app" }, omitted: undefined };
  const encoded = encodeFields(input);
  assert.equal(encoded.count.integerValue, "2");
  assert.equal(encoded.price.doubleValue, 12.5);
  assert.deepEqual(decodeValue(encoded.meta), { source: "app" });
  assert.deepEqual(decodeValue(encoded.tags), ["a", "b"]);
  assert.equal("omitted" in encoded, false);
});

test("rejects malformed Firestore document paths", () => {
  assert.deepEqual(normalizeDocumentPath("merchants/m1/branches/b1"), ["merchants","m1","branches","b1"]);
  assert.throws(() => normalizeDocumentPath("merchants/m1/branches"), /alternate/);
  assert.throws(() => normalizeDocumentPath("merchants//branches/b1"), /alternate/);
});

test("Firestore update masks quote literal field names", () => {
  const client = new FirestoreRestClient(env, { accessTokenProvider: provider, fetchImpl: async () => Response.json({}) });
  const write = client.makeUpdateWrite("users/u1", { "display.name": "R" }, { exists: true, updateMask: ["display.name"] });
  assert.deepEqual(write.updateMask.fieldPaths, ["`display.name`"]);
});

test("Firestore client reads document and decodes fields", async () => {
  const client = new FirestoreRestClient(env, {
    accessTokenProvider: provider,
    fetchImpl: async url => {
      assert.match(String(url), /documents\/users\/u1$/);
      return Response.json({ name: "projects/cholvo-staging/databases/(default)/documents/users/u1", fields: { displayName: { stringValue: "Rider" } } });
    }
  });
  const doc = await client.get("users/u1");
  assert.equal(doc.id, "u1");
  assert.equal(doc.displayName, "Rider");
});


test("repository create, update and delete use Firestore preconditions", async () => {
  const writes = [];
  const client = {
    commit: async items => { writes.push(...items); },
    makeUpdateWrite: (path, data, opts) => ({ type: "update", path, data, opts }),
    makeDeleteWrite: (path, opts) => ({ type: "delete", path, opts }),
    get: async path => ({ id: path.split("/").at(-1), state: "saved" })
  };
  const repo = new FirestoreRepository(env, { client });
  await repo.create("orders/o1", { state: "new" });
  await repo.update("orders/o1", { state: "confirmed" });
  await repo.delete("orders/o1");
  assert.equal(writes[0].opts.exists, false);
  assert.equal(writes[1].opts.exists, true);
  assert.deepEqual(writes[1].opts.updateMask, ["state"]);
  assert.equal(writes[2].opts.exists, true);
});

test("transaction commits writes after reads", async () => {
  const calls = [];
  const client = {
    beginTransaction: async () => "txn-1",
    get: async (path, options) => { calls.push(["get", path, options.transaction]); return { balance: 100 }; },
    makeUpdateWrite: (path, data, opts) => ({ update: { name: path, fields: data }, ...opts }),
    makeDeleteWrite: path => ({ delete: path }),
    commit: async (writes, transaction) => { calls.push(["commit", writes.length, transaction]); },
    rollback: async () => { calls.push(["rollback"]); }
  };
  const result = await runTransaction(env, async tx => {
    const user = await tx.get("wallets/u1");
    tx.update("wallets/u1", { balance: user.balance - 20 });
    return "ok";
  }, { client });
  assert.equal(result, "ok");
  assert.deepEqual(calls.at(-1), ["commit", 1, "txn-1"]);
});

test("transaction enforces reads before writes", async () => {
  const client = {
    beginTransaction: async () => "txn-2",
    get: async () => null,
    makeUpdateWrite: () => ({}),
    commit: async () => {},
    rollback: async () => {}
  };
  await assert.rejects(() => runTransaction(env, async tx => {
    tx.create("orders/o1", { state: "new" });
    await tx.get("orders/o1");
  }, { client }), /all reads before writes/);
});

test("transaction retries an ABORTED commit", async () => {
  let commits = 0, callbacks = 0;
  const client = {
    beginTransaction: async () => `txn-${callbacks+1}`,
    get: async () => null,
    makeUpdateWrite: () => ({}),
    makeDeleteWrite: () => ({}),
    commit: async () => {
      commits++;
      if (commits === 1) throw new FirestoreApiError("aborted", { status: 409, code: "ABORTED", retryable: true });
    },
    rollback: async () => {}
  };
  const result = await runTransaction(env, async tx => { callbacks++; tx.create("orders/o1", { state: "new" }); return 7; }, { client, sleep: async () => {} });
  assert.equal(result, 7);
  assert.equal(callbacks, 2);
});

test("idempotency stores result in the same transaction and replays completed result", async () => {
  const store = new Map();
  const client = {
    beginTransaction: async () => "idem-tx",
    get: async path => store.get(path) || null,
    makeUpdateWrite: (path, data) => ({ path, data }),
    commit: async writes => { for (const write of writes) store.set(write.path, write.data); },
    rollback: async () => {}
  };
  const requestHash = "a".repeat(64);
  let executions = 0;
  const options = { client };
  const first = await runIdempotent(env, { scope: "order:create:user1", key: "client-key-123", requestHash }, async tx => {
    executions++;
    tx.create("orders/o1", { state: "created" });
    return { status: 201, body: { orderId: "o1" } };
  }, options);
  const second = await runIdempotent(env, { scope: "order:create:user1", key: "client-key-123", requestHash }, async () => {
    executions++;
    return { status: 201, body: {} };
  }, options);
  assert.equal(first.replayed, false);
  assert.equal(second.replayed, true);
  assert.equal(second.body.orderId, "o1");
  assert.equal(executions, 1);
});


test("idempotency rejects reuse of the same key with a different request hash", async () => {
  const store = new Map();
  const client = {
    beginTransaction: async () => "idem-tx",
    get: async path => store.get(path) || null,
    makeUpdateWrite: (path, data) => ({ path, data }),
    commit: async writes => { for (const write of writes) store.set(write.path, write.data); },
    rollback: async () => {}
  };
  const options = { client };
  const common = { scope: "order:create:user1", key: "same-key-123", requestHash: "b".repeat(64) };
  await runIdempotent(env, common, async () => ({ status: 201, body: { ok: true } }), options);
  await assert.rejects(
    () => runIdempotent(env, { ...common, requestHash: "c".repeat(64) }, async () => ({ status: 201, body: {} }), options),
    error => error.code === "IDEMPOTENCY_KEY_REUSED" && error.status === 409
  );
});

test("audit event redacts sensitive metadata and writes create-only", () => {
  const writes = [];
  const tx = { create: (path, data) => writes.push({ path, data }) };
  const id = createAuditEvent(tx, {
    actorUid: "admin-1", actorRole: "admin", action: "merchant.verify",
    targetType: "merchant", targetId: "m1",
    metadata: { phone: "01700000000", nested: { email: "private@example.com", count: 2 } }
  });
  assert.ok(id);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].data.metadata.phone, "[REDACTED]");
  assert.equal(writes[0].data.metadata.nested.email, "[REDACTED]");
  assert.equal(writes[0].data.metadata.nested.count, 2);
});

test("public database errors never expose upstream details", () => {
  const result = toPublicDatabaseError(new FirestoreApiError("private upstream detail", { status: 503, code: "UNAVAILABLE" }));
  assert.equal(result.status, 503);
  assert.equal(result.message.includes("private"), false);
});
