# CHOLVO Phase 13C — Durable Offer Timeout Watchdog

## Implemented
- Added `backend/functions/_shared/logistics/offer-timeout-processor.js`.
- The processor scans at most 100 `deliveries` currently in `offered` state, checks the persisted `assignment.expiresAt`, and re-reads each candidate inside a Firestore transaction before changing it.
- Expired offers are marked `expired`; the matching order lock is removed only when it still points to that delivery.
- The expired delivery is removed from the rider's multi-active assignment index without disturbing any other active assignment.
- A durable `dispatchJobs/{deliveryId}` record is created/updated with state `needs_candidate` and reason `offer_timeout`.
- Added a standalone Cloudflare Worker at `backend/dispatch-scheduler/` with a one-minute Cron watchdog and a Wrangler configuration template.
- Added tests for expiration, lock cleanup, preserving another active order, future offers, and repeated sweep idempotency.

## Verification
- Backend tests: 306 total; 304 passed, 0 failed, 2 skipped.
- `npm run check`: passed.
- `npm run static-check`: passed.
- Scheduler entry JavaScript syntax: passed.
- No live Firebase/Cloudflare calls, no secrets changes, and no deployment.

## Important limitations
- Cloudflare Cron is configured for every minute. It is a watchdog cadence and **does not guarantee processing exactly 20 seconds after an offer**. The offer expiry timestamp remains 20 seconds by default, but the sweep can process it later.
- This increment does not yet select the next rider. It places an idempotent durable job in `needs_candidate`; candidate discovery/ranking and sequential offer creation are a later increment.
- The processor scans a bounded batch of 100 offered deliveries per run. A production rollout needs pagination/lease control and operational monitoring before high-volume use.
- The worker needs `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT_JSON` configured as Cloudflare Worker variables/secrets. Use a dedicated least-privilege service account. No credentials are included in this ZIP.
- The worker is a separate Cloudflare Worker; it is not automatically deployed by the existing Pages site.

## Next
1. Define canonical pickup coordinates/service-area mapping for parcel, food, and merchant orders.
2. Build candidate eligibility and ranking (approved/active, online, fresh GPS, service area, below capacity, no pending offer).
3. Claim `needs_candidate` jobs safely and create sequential offers with no duplicate rider in one dispatch cycle.
4. Add Admin waiting queue, manual assign/reassign, history and failure reasons.
5. Add Rider App offer UX and run Firebase Emulator + staging end-to-end tests.
