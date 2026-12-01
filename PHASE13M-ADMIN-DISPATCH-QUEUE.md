# CHOLVO Phase 13M — Admin Dispatch Queue and Settings UI

## Implemented

- Added authenticated Admin-only `GET /api/admin/dispatch/queue` endpoint.
- Queue combines durable `waiting_admin` and `needs_candidate` dispatch jobs, deduplicates by delivery ID, filters cancelled/delivered deliveries, and returns a bounded maximum of 100 summaries.
- Queue summaries include dispatch state/reason/attempt, delivery state, previous/current rider IDs, reference, pickup/drop-off labels and customer name where available. No customer phone or payment details are returned.
- Added Admin dashboard `Dispatch Queue` view with refreshable waiting/retry cards.
- Added Admin UI controls for `autoDispatchEnabled`, `maxActiveOrders`, `offerTimeoutSeconds`, and `dispatchRadiusKm`, backed by the existing authenticated settings GET/PATCH endpoints.
- Automatic Dispatch remains OFF by default. UI warning explicitly advises against enabling it before end-to-end rider offer and staging verification.
- Existing Orders page manual rider assignment remains the manual override for legacy tracking-number orders. This phase does not yet add a direct assign/retry action to the new queue view, nor a complete dispatch audit-history screen.

## Verification

- Backend tests: 333 total; 331 passed, 0 failed, 2 skipped.
- `npm run check`: PASS.
- `npm run static-check`: PASS.
- Website Admin integration tests: 5 passed, 0 failed.
- `admin-api.js` syntax: PASS.
- Admin HTML inline JavaScript syntax: PASS.
- No browser UI, Firebase Emulator, live Firebase, Cloudflare staging, Android/iOS or production test was performed.

## Limitations / remaining work

1. Admin queue currently provides read-only queue visibility. Add guarded manual retry and direct manual assignment controls for both legacy and canonical merchant orders.
2. Add dispatch history/audit timeline, filters and pagination. Current queue is capped at 100 jobs per state.
3. Existing website legacy order list still depends on legacy Firestore reads; all old direct-write/order-creation paths must be audited and migrated to backend APIs.
4. Rider App still polls assignments every 12 seconds. Push sender and verified Android/iOS push delivery are not complete.
5. Merchant Branch GPS management UI and legacy Restaurant GPS population remain.
6. Firebase Emulator/security rules tests, real-device builds, staging E2E, monitoring/recovery and production deployment remain outstanding.

## Deployment

Not deployed. No production data was changed. Automatic Dispatch remains disabled unless an Admin explicitly enables it.
