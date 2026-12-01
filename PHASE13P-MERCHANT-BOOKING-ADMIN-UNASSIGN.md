# CHOLVO Phase 13P — Merchant Booking API Migration and Safe Rider Unassign

## Implemented

- Migrated Merchant App legacy parcel booking from direct Firestore batch writes (`orders/{tn}` + `tracking/{tn}`) to authenticated `POST /api/legacy/parcels`.
- Booking now supplies an `Idempotency-Key`, preserves the generated tracking number for media upload, and reuses the same key/tracking number on network retries until the form changes or booking succeeds.
- The backend now creates the order, tracking record, audit/event records and initial dispatch job atomically for this Merchant App booking path.
- Added Admin-only `POST /api/admin/legacy-orders/{trackingNumber}/unassign`.
- Admin rider removal now uses a backend transaction rather than deleting rider fields directly in Firestore.
- Unassign is allowed only while the delivery is still `offered`; it cancels the offer, releases the rider active-assignment lock and order lock, clears the legacy projection, marks the dispatch job `waiting_admin`, records the previous rider to prevent immediate re-offer on retry, and writes an audit event.
- Accepted/in-progress deliveries and unmanaged legacy assignments fail closed instead of silently corrupting locks.

## Verification

- Backend tests: 340 total; 338 passed, 0 failed, 2 skipped.
- `npm run check`: PASS.
- `npm run static-check`: PASS.
- Website Admin integration tests: 6 passed, 0 failed.
- Merchant App tests: 13 total; 12 passed, 0 failed, 1 skipped.
- Merchant and Rider JSX syntax transpile checks: PASS.
- No Android/iOS build, browser UI, live API, Firebase Emulator, Cloudflare staging or production test was performed.

## Remaining work

1. Audit and migrate any remaining live legacy direct Firestore order creation/update paths. `website/food.js` contains an older direct-write food flow but is not included by the current `website/index.html`; do not treat it as active without confirming deployment assets.
2. Dispatch audit/history timeline, pagination and operational filters.
3. Admin UI and API staging verification, especially concurrent scheduler/manual-assignment/unassign races.
4. Populate existing branch and legacy Restaurant pickup GPS; add legacy Restaurant GPS Admin maintenance workflow.
5. Verify server-side FCM sending and timely Rider App notification delivery; the app still polls every 12 seconds.
6. Firebase Emulator/security rules tests, app builds, real-device tests, staging E2E, load/race tests, monitoring/recovery and production deployment.

## Deployment

Not deployed. No production data was changed. Automatic Dispatch remains disabled unless an Admin explicitly enables it.
