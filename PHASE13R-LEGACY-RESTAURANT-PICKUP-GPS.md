# CHOLVO Phase 13R — Legacy Restaurant Pickup GPS Admin Workflow

## Implemented

- Extended the Admin-only Pickup GPS endpoint to support `legacy_restaurant` targets at `restaurants/{restaurantId}` in addition to legacy orders and merchant branches.
- Admin Pickup GPS screen now includes a Legacy Restaurant target type, so existing customer-food restaurants can receive pickup GPS using the existing map editor.
- Admin API adapter validates and accepts the new target type.
- Existing `serviceAreaId` is preserved when Admin updates only coordinates and omits the service-area field; explicitly supplied values are still validated against active `serviceZones` records.
- Added tests confirming restaurant GPS is saved and existing service area is preserved.
- New customer food orders already copy trusted `restaurants/{id}.pickupLocation` into the food order; merchant acceptance then copies it into the legacy delivery order. This closes the Admin maintenance path for that existing propagation contract.

## Verification

- Backend tests: 344 total; 342 passed, 0 failed, 2 skipped.
- `npm run check`: PASS.
- `npm run static-check`: PASS.
- Website Admin integration tests: 7 passed, 0 failed.
- Merchant App tests: 13 total; 12 passed, 0 failed, 1 skipped.
- Rider App tests: 11 total; 10 passed, 0 failed, 1 skipped.
- Admin inline JavaScript syntax: PASS.
- No actual restaurant records were changed. No live API, browser UI, Firebase Emulator, Cloudflare staging, Android/iOS build or production test was performed.

## Remaining work

1. Populate GPS for existing `restaurants/{id}` and `branches/{id}` records. The new UI does not automatically geocode or infer coordinates from text addresses.
2. Confirm service-area IDs for each restaurant/branch and ensure matching rider service-area membership.
3. Complete dispatch history timeline, pagination and operational filters.
4. Verify FCM configuration and real Android/iOS push notifications; unit tests use mocked FCM only.
5. Run Firebase Emulator/security rules tests (the supplied workspace has no installed `firebase-tools` / rules-test dependencies).
6. Install/build all Android/iOS apps in a dependency-enabled environment, then run real-device and staging E2E tests.
7. Perform race/load tests, monitoring/recovery setup and production deployment only after explicit approval.

## Deployment

Not deployed. No production data was changed. Automatic Dispatch remains disabled unless an Admin explicitly enables it.
