# CHOLVO Phase 13S — Admin Dispatch History

## Implemented

- Added Admin-only `GET /api/admin/dispatch/history` using the existing immutable `adminAuditLogs` records.
- History filters to delivery lifecycle events and dispatch retry requests; unrelated merchant/rider/admin events are excluded.
- Added a Dispatch History panel to the Admin Dispatch Queue page with refresh and event details (delivery ID, action, timestamp, actor role/UID, and available rider/reason metadata).
- The endpoint is bounded to the latest 100 matching audit records. Pagination and date/action filters are not implemented yet.
- The Admin Pickup GPS tool also now supports Legacy Restaurant targets and preserves existing service-area IDs when coordinates are updated without a new area value (Phase 13R).

## Verification

- Backend tests: 346 total; 344 passed, 0 failed, 2 skipped.
- `npm run check`: PASS.
- `npm run static-check`: PASS.
- Website Admin integration tests: 7 passed, 0 failed.
- Merchant App tests: 13 total; 12 passed, 0 failed, 1 skipped.
- Rider App tests: 11 total; 10 passed, 0 failed, 1 skipped.
- Admin inline JavaScript syntax: PASS.
- Merchant and Rider JSX syntax transpile checks: PASS.
- No browser UI, Firebase Emulator, live Firebase, Cloudflare staging, real FCM, Android/iOS build or production test was performed.

## Remaining work

1. Pagination/date/action filters for dispatch history; current endpoint returns at most 100 events.
2. Populate existing restaurant and branch GPS records; the map editor is ready but no production records were changed.
3. Verify FCM credentials/API permissions and real push notifications on Android and iOS.
4. Run Firebase Emulator/security rules tests (dependencies are absent from this workspace).
5. Build all three apps for Android and iOS in a dependency-enabled environment; run physical-device and staging E2E tests.
6. Perform concurrency/load testing for scheduler vs Admin manual assign/retry/unassign, then monitoring/recovery setup.
7. Production deployment requires separate explicit approval; it has not been performed.

## Deployment

Not deployed. No production data was changed. Automatic Dispatch remains disabled unless an Admin explicitly enables it.
