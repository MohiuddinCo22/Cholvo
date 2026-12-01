# Remaining Integration Tasks (exact list)

Legend: **[blocked-by-owner]** needs a decision · **[env]** cannot be done in the sandbox.

## Must do before any deployment
- **R0 [env][blocked-by-owner]** Verify the target project (guard script) — `cholvo-staging` is unverified.
- **R1 [env][BLOCKED]** Run the emulator suites (`npm run preflight:emulator`, then `npm run test:emulator:phase11` and `npm run test:emulator`). **Not run.** Note: the old suites load phase2/phase10 rules; only the new `phase11.rules.test.js` targets the Phase 11 files, and it has never been executed. Reviewer's earlier run failed with *permission denied* (cause unconfirmed).
- **R2 [env][BLOCKED]** Create and commit lockfiles (`npm install --package-lock-only` in root and `rules-tests`; `npm run verify:lockfiles`), then `npm ci && node --test tests/phase11-jose.test.js` to execute the real-jose tests (written, not yet run). The routes test only exercises the no-Bearer 401 path. Real JWT verification, a live Firestore REST transaction (the fake models optimistic concurrency), and a Telegram/Storage round-trip were **not** exercised.
- **R2b [env]** Provision admin role claims (Step 2).

## Client work (none of these apps were modified)
- **R3 Admin panel** (`admin.html`): assign riders via `POST /deliveries/dispatch` with `Idempotency-Key` + then call `notify-rider`; approve/reject riders via `/admin/riders/*/verification`; stop client writes of `approvalStatus`. (`notify-rider.js` is not triggered by the server dispatch.)
- **R4 Website guest booking**: needs an anonymous-safe endpoint (Turnstile/App Check, rate limit) before `orders`/`tracking` client create can be closed.
- **R5 Rider App**: swap `riders`/`orders`/`tracking` writes (`util.js` stage writer, `orders.jsx`, location/online toggle) for the API; add KYC upload (Storage) for admin-created riders; keep reading `orders` for the list until an assignments UI uses `GET /riders/me/assignments`.
- **R6 Customer App**: `Track.jsx` → `GET /orders/{TN}/tracking`; `Parcel.jsx`/`Anything.jsx` → `POST /legacy/parcels`; then sunset public `tracking/{tn}` read.
- **R7 Merchant App**: `BookingForm.jsx` → `/legacy/parcels`; `FoodOrders.jsx` → `/legacy/food-orders/*/decision`; keep media upload to the TN returned (or the proposed `tn`).

## Backend follow-ups
- **R8** Server endpoint for legacy order **cancel** (merchant/admin) so `merchantMayCancel` client writes can be removed.
- **R9 [blocked-by-owner]** Rider KYC for admin-created riders: confirm the Rider App KYC upload path, or define an *audited admin attestation* policy (not implemented on purpose).
- **R10 [blocked-by-owner]** `LEGACY_DELIVERY_PROOF` default (optional now) and `--strict` handling of riders approved without KYC evidence.
- **R11** FCM push on server dispatch (move `notify-rider` logic server-side or call it from the admin client).
- **R12** Phase 9 order status after delivery events (no post-accept states exist) and Phase 9 `foodOrders → orders/merchantOrders` + `restaurants/menu → products` catalog migration (Phase 12).
- **R13** Rate limiting for `/legacy/parcels` (Cloudflare WAF/rules) and a scheduled sweeper for expired offers/stale locks (currently reclaimed lazily).
- **R14** Optional eager rider-upgrade script (planner output → staged writes), staging-only.

- **R15** `authenticate()` maps every jwtVerify failure to **503** (should be 401 for expired/forged tokens). Documented by a `todo` test in `phase11-jose.test.js`; fix only after the real-jose run.
- **R16** The four client apps remain unmodified (see R3–R7).


## Update — Customer and Merchant legacy food-order API integration

Implemented after the original Phase 11 report:
- `POST /legacy/food-orders` with server-side customer profile, restaurant and menu price resolution plus idempotency.
- `GET /legacy/food-orders` with customer/merchant UID scoping.
- `POST /legacy/food-orders/{foodOrderId}/cancel` with a placed-only cancellation state transition.
- Customer App checkout, order list polling and cancellation now use these APIs.
- Merchant App food-order list polling and accept/reject/ready actions now use these APIs.

Still outstanding: migrate merchant tracking reads to API; migrate Customer restaurant/menu catalog reads only if later rules require it; full Vite/Android builds; Firebase Emulator and live staging integration tests.
