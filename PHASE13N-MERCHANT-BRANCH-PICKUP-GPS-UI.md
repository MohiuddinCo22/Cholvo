# CHOLVO Phase 13N — Merchant Branch Pickup GPS Management

## Implemented

- Added authenticated `GET /api/merchants/{merchantId}/branches` endpoint. Merchant owner or active staff with `branch.manage` permission can list only their own branches.
- Response is field-allowlisted and omits unrelated/private branch data.
- Merchant App profile now has a Branch Pickup GPS screen.
- Screen loads the merchant's branches, displays active/inactive state and address, allows current-device GPS capture or manual latitude/longitude entry, and saves through the authenticated branch PATCH endpoint.
- Inactive branches cannot be edited in the app.
- Changed branch GPS PATCH semantics so omitting `serviceAreaId` preserves the branch's existing service area instead of silently clearing it.
- Added tests for branch list ownership/permission, field allowlisting, and preserving existing service area.

## Verification

- Backend tests: 336 total; 334 passed, 0 failed, 2 skipped.
- `npm run check`: PASS.
- `npm run static-check`: PASS.
- Website Admin integration tests: 5 passed, 0 failed.
- Merchant App tests: 12 total; 11 passed, 0 failed, 1 skipped.
- TypeScript JSX transpile/syntax checks: Merchant App PASS; Rider App PASS.
- Merchant App production build: NOT VERIFIED — Vite dependency is not installed in the supplied workspace. No package installation or network dependency fetch was attempted.
- No live API, Firebase Emulator, physical device, Android/iOS build or production test was performed.

## Limitations / remaining work

1. Merchant branch screen currently captures device GPS or manual coordinates; it does not include a map picker. Admin Pickup GPS map remains available as a fallback.
2. Existing branches still need actual GPS values entered by merchants/admins. Adding the UI does not populate historical branch records.
3. Legacy `restaurants/{id}` pickup GPS maintenance/propagation needs a separate Admin workflow and data audit.
4. Admin Dispatch Queue still needs direct manual retry/assignment controls and dispatch history.
5. Rider App polling is still 12 seconds; verified server push delivery and Android/iOS notification behavior remain untested.
6. Firebase Emulator/security rules tests, app builds, real-device tests, staging E2E, monitoring/recovery and production deployment remain outstanding.

## Deployment

Not deployed. No production data was changed. Automatic Dispatch remains disabled unless an Admin explicitly enables it.
