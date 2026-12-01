# CHOLVO Phase 6 — Firestore Repository & Transaction Layer

## Included modules
- Existing Phase 3 `functions/_shared/http.js` and Phase 1 `functions/api/health.js` are included so the Phase 5 API imports resolve.
- `functions/_shared/firestore/values.js`: Firestore REST value encoding/decoding.
- `functions/_shared/firestore/errors.js`: normalized database errors and safe public mapping.
- `functions/_shared/firestore/client.js`: authenticated Firestore REST client, document path validation, transaction begin/commit/rollback and write builders.
- `functions/_shared/firestore/repository.js`: basic get/create/set/update/delete repository operations.
- `functions/_shared/firestore/transaction.js`: read-before-write transaction facade with bounded retry on Firestore `ABORTED`.
- `functions/_shared/firestore/idempotency.js`: transactionally persisted idempotency result records.
- `functions/_shared/audit.js`: immutable create-only audit event writes with recursive sensitive-field redaction.

## Runtime requirements
- Cloudflare Pages Functions / Workers runtime with `fetch`, `crypto.subtle`, `crypto.randomUUID`, `TextEncoder`, `URL`, `Headers`, and `Response`.
- `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT_JSON` are server-only bindings.
- Existing Phase 5 `google-oauth.js` provides Google access tokens.
- Service account must have only the Firestore permissions required by the API (document read/write, transaction operations) in the target project.

## Usage
```js
import { runTransaction } from "../_shared/firestore/transaction.js";
import { createAuditEvent } from "../_shared/audit.js";

const result = await runTransaction(env, async tx => {
  const order = await tx.get("orders/order-123");
  if (!order) throw new Error("ORDER_NOT_FOUND");
  tx.update("orders/order-123", { state: "confirmed", schemaVersion: 1 });
  createAuditEvent(tx, {
    actorUid: user.uid,
    actorRole: user.role,
    action: "order.confirm",
    targetType: "order",
    targetId: "order-123",
    metadata: { previousState: order.state }
  });
  return { ok: true };
});
```

## Idempotency
`runIdempotent(env, {scope, key, requestHash, actorUid}, handler)` creates the business writes and the completed idempotency record in one Firestore transaction. `requestHash` must be the SHA-256 hex digest of a canonicalized request body. The caller must bind `scope` to the authenticated actor and operation. A repeated key with a different hash returns a 409-style error; a completed matching key returns the stored response.

Firestore TTL policy must be configured separately on `idempotencyRecords.expiresAt` if automatic expiry is desired. Expired records are not automatically ignored by this package; choose and implement an explicit expiry policy before enabling TTL deletion.

## Transaction safety
- All reads must happen before writes in a transaction callback.
- Transaction callbacks may be retried after `ABORTED`; do not perform external side effects inside them. Send notifications only after successful commit, ideally through an outbox.
- Retry is bounded (default 5, maximum 10 attempts) and only retries Firestore `ABORTED` commit errors.
- A transaction with no writes is rolled back.
- Create/update/delete preconditions are enforced using Firestore `currentDocument` exists checks.

## Important limitations / follow-up
- This package intentionally does not implement collection queries, pagination, batch writes, Cloudflare rate limiting, or an outbox dispatcher yet.
- `FirestoreRepository.update` supports top-level field patches and quotes literal field names in update masks; nested object merge semantics should be added only with explicit allowlists.
- Firestore REST transaction semantics and IAM must be verified in Firebase Emulator/staging.
- No production Firebase, Firestore data, Cloudflare secrets, rules, or deployment were changed.
