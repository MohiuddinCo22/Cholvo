import { runTransaction } from "./transaction.js";

const encoder = new TextEncoder();

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function validate({ scope, key, requestHash }) {
  if (typeof scope !== "string" || !scope.trim() || scope.length > 180) throw new TypeError("A valid idempotency scope is required.");
  if (typeof key !== "string" || key.length < 8 || key.length > 200) throw new TypeError("Idempotency-Key must contain 8–200 characters.");
  if (typeof requestHash !== "string" || !/^[a-f0-9]{64}$/i.test(requestHash)) throw new TypeError("requestHash must be a SHA-256 hex digest.");
}

export async function runIdempotent(env, { scope, key, requestHash, actorUid = null, ttlSeconds = 86400 }, handler, options = {}) {
  validate({ scope, key, requestHash });
  if (typeof handler !== "function") throw new TypeError("An idempotent operation handler is required.");
  const docId = await sha256(`${scope}\n${key}`);
  const path = `idempotencyRecords/${docId}`;

  return runTransaction(env, async tx => {
    const existing = await tx.get(path);
    if (existing) {
      if (existing.requestHash !== requestHash) {
        const error = new Error("Idempotency key was already used with a different request.");
        error.code = "IDEMPOTENCY_KEY_REUSED";
        error.status = 409;
        throw error;
      }
      if (existing.state === "completed") {
        return { replayed: true, status: existing.responseStatus, body: existing.responseBody };
      }
      const error = new Error("An operation with this idempotency key is already in progress.");
      error.code = "IDEMPOTENCY_IN_PROGRESS";
      error.status = 409;
      throw error;
    }

    const result = await handler(tx);
    if (!result || !Number.isInteger(result.status) || result.status < 200 || result.status > 599) {
      throw new TypeError("Idempotent handler must return { status, body }.");
    }
    tx.create(path, {
      schemaVersion: 1,
      scope,
      requestHash,
      actorUid,
      state: "completed",
      responseStatus: result.status,
      responseBody: result.body ?? null,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + Math.max(60, ttlSeconds) * 1000)
    });
    return { replayed: false, ...result };
  }, options);
}
