# CHOLVO 2.0 — Phase 11 Architecture & Compatibility Report

Status: implemented and tested in a sandbox. **Nothing was deployed. No production or staging Firebase/Cloudflare resource was contacted or changed.**

> **None of the four client applications was modified or rebuilt: the Website + admin panel, the Customer App, the Rider App and the Merchant App are exactly as received.** Phase 11 delivers the *server side* (adapters, endpoints, rules candidates, migration tooling) plus one website patch kept separately in `patches/website/` (not applied to the website source). Until each client is switched, it keeps using its legacy direct Firestore writes.
>
> **Verification limits:** the Firebase Emulator has **not** been run (blocked); the Phase 11 rules are verified only by static comparison. The real-`jose` JWT tests were written but could not be executed in the authoring sandbox. No lockfile exists (blocked: no network). See `07-test-results.md` and `10-status-completed-remaining-blocked.md`.

## 1. What was inspected
Website + admin dashboard, Customer App, Rider App, Merchant App, Backend Phase 10 (the `-audited` archive, a strict superset of the other two Phase 10 archives; verified by diff). Baseline Phase 10 suite: 74/74 pass before any change.

## 2. Findings that drove the design

| # | Finding | Consequence |
|---|---|---|
| F1 | `orders`, `riders`, `merchants` are **shared collection names** with incompatible schemas. Legacy `orders` are keyed by tracking number `CHV-XXXXXX`; Phase 9 orders by 32-hex ids. Legacy `riders/{uid}` and Phase 10 `riders/{uid}` are the same path. Legacy `merchants/{uid}` (`blocked`) vs Phase 7 `merchants/{id}` (`ownerUid`,`status`). | Classification is by **shape** (id pattern / `status` field / `ownerUid`), never by collection name. Nothing is renamed or deleted. |
| F2 | A rider approved through Phase 10 had no `approvalStatus`; the legacy Rider App and legacy rules gate on `approvalStatus == 'APPROVED'`. | Canonical `status` is authoritative; `approvalStatus / active / isOnline / name / authUid` are **server-written mirrors**. |
| F3 | Legacy admin identity is the e-mail `admin@cholvo.com`; Phase 10 rules/API use role claims. | Admin claims must be provisioned **before** the new rules (prerequisite, see migration plan). No automatic e-mail→admin grant was added (that would be a privilege backdoor). |
| F4 | Phase 10 dispatch had **no per-order lock**: the same merchant order could be offered to two riders. | New `orderDeliveryLocks/{orderKey}` read inside every dispatch transaction. |
| F5 | Customer App also writes parcel `orders` directly (not in the original list). Legacy orders carry no customer uid. | `POST /api/legacy/parcels` binds `ownerUid`; tracking ownership rules defined (§5). |
| F6 | Phase 10 returned `{status:201, delivery}` as an HTTP 200 body; `registerRider` re-wrote `createdAt` as a string (decoded Timestamps are ISO strings); a **suspended** rider could reset to pending by re-registering. | Fixed: explicit `body`, `createdAt` never round-tripped, only `rejected` riders may re-register. |
| F7 | Decoded Timestamps are strings and `updateMask` treated `a.b` as one literal field. A read-modify-write of legacy `stageTimes`/`times` would corrupt types. | New `makePatchWrite` / `tx.patch` with true nested paths. Regression-tested incl. backtick/backslash names. |
| F8 | The public website guest booking and the Customer App parcel booking share one rule branch (`merchantUid == null`). | That branch **cannot be closed** until the website guest flow has its own endpoint (remaining task R4). |

## 3. Components added (backend)
- `compat/legacy-schema.js` — pure adapters: `normalizeLegacyOrder`, `normalizeRider`, `legacyRiderMirror`, `canonicalRiderUpgradePatch`, `normalizeMerchant`, `normalizeFoodOrder`, phone/e-mail identity helpers, status maps, Dhaka-time labels.
- `compat/collection-map.js` — machine-readable map (cross-checked by a test against the real legacy rules file).
- `compat/parcels.js` — `createLegacyParcel` (server-side replacement for client writes of `orders`+`tracking`).
- `compat/food-orders.js` — `decideLegacyFoodOrder` (accept/reject/ready bridge).
- `compat/migration-plan.js` + `scripts/phase11-plan-rider-migration.mjs` — offline dry-run planner (no apply mode exists).
- `logistics/service.js` (rewritten, Phase 10 behaviour kept) — dual-target dispatch, locks, idempotency, stage endpoint, legacy projection, legacy-aware tracking, rider identity.
- `firestore/client.js`+`transaction.js` — `patch` primitive. `phase7/handler.js` — `idempotencyFrom`.
- Routes: `POST /legacy/parcels`, `POST /legacy/food-orders/{id}/decision`, `POST /deliveries/{id}/stage`, `GET /riders/me`; `POST /deliveries/dispatch` extended.
- Tools: `scripts/compare-rules.mjs`, `scripts/assert-safe-firebase-target.mjs`.
- Candidate rules: `firestore.rules.phase11` (transitional), `firestore.rules.phase11-postcutover`.
- Website patch (`patches/website/`): `create-rider.js`, `_lib/rider-doc.js`, `firebase.json`, rules copy.

## 4. Single rider identity & approval lifecycle
- One document: `riders/{firebaseUid}` (uid preserved from legacy).
- States: `pending_verification → verification_submitted → active`, plus `rejected`, `suspended`.
- **Authority:** canonical `status` when present. If a legacy mirror is *more restrictive* (BLOCKED / REJECTED / `active:false`) the most restrictive state wins (fail closed, drift reported). A legacy `APPROVED` mirror can **never** promote a canonical rider (tested: the old admin panel approving a pending canonical rider has no effect).
- Legacy-shaped documents (no `status`) are read through: `APPROVED && active!==false` → `active` (grandfathered), upgraded in place, additively, on first server write.
- Approval only via `POST /admin/riders/{uid}/verification` (admin). Canonical riders need Storage KYC `submitted`; legacy self-sign-ups need legacy evidence (`photo` on the doc + `riders/{uid}/docs/nidFront`). Approval allocates `riderCode` from `config/riderCounter` exactly like the old admin button and writes the legacy mirror.
- `create-rider.js` now creates **PENDING** only (create-only precondition).
- Riders without an app login (admin-added docs with random ids) are never dispatchable.

## 5. Tracking compatibility
`GET /api/orders/{id}/tracking`: `CHV-…` ids take the legacy path, others the Phase 9 path (unchanged).
Legacy access levels: `admin`, `merchant` (merchantUid), `owner` (ownerUid, or customer of the linked foodOrder) → full incl. live rider location; `phone_match` (pre-Phase-11 customer parcels, matched by the phone inside the customer login e-mail) → **status/times only, never location**, because that identity is not OTP-verified. Everything else returns **404** (no tracking-number existence oracle). Rider identity/phone are never returned. Legacy public `tracking/{tn}` reads are **not removed** (old app versions); sunset is a remaining task.

## 6. Dispatch & duplicate protection
- Body: exactly one of `merchantOrderId` | `trackingNumber`, plus `riderUid`. Legacy dispatch is **admin only** (matches legacy behaviour); Phase 9 scope rules unchanged.
- One `orderDeliveryLocks/{legacy_TN | mo_ID}` per order, read in the same transaction (optimistic concurrency ⇒ losers retry and see the lock). Stale holders (expired offer, cancelled/returned/delivered/reassigned legacy order) are reclaimed; delivered orders can never be re-dispatched. One active assignment per rider (kept).
- `Idempotency-Key` is **required** at the route (8–200 printable chars); replays return the stored response; key reuse with a different body ⇒ 409; failed attempts are not recorded.
- Legacy projection written server-side with the exact legacy fields (`riderId, riderName, riderPhone, riderAssignedAt, riderAssignedBy, riderStage, stageTimes.*, status, tracking.status/times, statusHistory`, `riderFee` from `config/riderSystem.perDelivery`).

## 7. Decisions you must confirm (defaults chosen)
1. **Delivery proof for legacy orders** defaults to *optional* (`LEGACY_DELIVERY_PROOF=optional`) because the legacy Rider App cannot capture proof; set `required` once it can. Phase 9 deliveries always require proof.
2. **Legacy approved riders without KYC evidence** (made by the old `create-rider.js`): default keep active + flagged `legacy_unverified`; planner `--strict` demotes them.
3. **Admin-created riders need a KYC upload path** in the Rider App before they can be activated. Until then they stay pending (by design — otherwise the old bypass returns).
4. Legacy dispatch is admin-only; extend to merchants/operations only if wanted.

## 8. Honest limits
- Food flow is fixed at the **authority** level (server-validated, atomic, idempotent decision creating the legacy delivery order). Full unification into Phase 9 `orders/merchantOrders` needs the restaurant-menu → product-catalog migration (Phase 12).
- Phase 9 order status is not advanced by delivery events (Phase 9 defines no post-accept states) — carried from Phase 10.
- Client apps were **not modified**; they still use the legacy direct writes until switched (see remaining tasks). The server side is ready and the post-cutover rules are prepared but not applied.
