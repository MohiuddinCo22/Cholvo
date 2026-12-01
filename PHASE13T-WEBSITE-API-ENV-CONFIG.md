# CHOLVO Phase 13T — Website Admin API Environment Configuration

## Implemented

- Configured `window.CHOLVO_API_BASE` in `website/env.js` before `admin-api.js` loads.
- Staging website previews now target the same staging API host already used by Merchant/Rider apps: `https://dev-rider-management.cholvo.pages.dev`.
- Production website now targets the same API host already used by Merchant/Rider apps: `https://cholvo.pages.dev`.
- This removes the previous fail-closed configuration blocker for the Website Admin API adapter, while preserving the explicit environment split.
- Added an integration test verifying both API host selections.

## Verification

- Website Admin integration tests: 8 passed, 0 failed.
- Backend tests: 346 total; 344 passed, 0 failed, 2 skipped.
- Backend `npm run check`: PASS.
- Backend `npm run static-check`: PASS.
- Merchant App tests: 13 total; 12 passed, 0 failed, 1 skipped.
- Rider App tests: 11 total; 10 passed, 0 failed, 1 skipped.
- Admin inline JavaScript syntax: PASS.
- Merchant/Rider JSX syntax transpile checks: PASS.
- No deployed-site browser test or staging API request was performed.

## Remaining work

1. Verify the configured staging and production API hosts actually serve the latest backend routes in their respective Cloudflare environments.
2. Configure and verify `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_JSON`, Firebase Cloud Messaging API and FCM send permission in backend/scheduler environments.
3. Populate historical restaurant/branch GPS records and validate service-area mappings.
4. Complete dispatch-history pagination and filters.
5. Run Firebase Emulator/security tests, all Android/iOS builds, real-device push and app tests, staging E2E, concurrency/load tests, monitoring/recovery and deployment checks.
6. Production deployment has not been performed and requires explicit approval.

## Deployment

Not deployed. No production data was changed. Automatic Dispatch remains disabled unless an Admin explicitly enables it.
