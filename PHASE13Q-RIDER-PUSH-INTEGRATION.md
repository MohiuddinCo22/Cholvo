# CHOLVO Phase 13Q — Rider Offer Push Integration

## Implemented

- Added a server-side FCM HTTP v1 sender that loads the assigned rider's token, verifies the delivery is still `offered`, and sends delivery ID, tracking/reference, pickup/drop-off, charge and the server-authoritative expiry timestamp.
- Automatic Dispatch now attempts FCM after the offer transaction commits. Push failure never rolls back a committed offer; the durable job records best-effort notification outcome, while Rider App polling remains the fallback.
- Manual dispatch through the authenticated `/api/deliveries/dispatch` endpoint now attempts the same push sender after a new idempotent assignment is committed. Idempotent replays do not send duplicate pushes.
- Rider App push registration no longer tries to create an Android notification channel on iOS, which previously could abort the registration flow before requesting permissions. Registration errors are now listened for.
- Scheduler configuration comments now document that `FIREBASE_SERVICE_ACCOUNT_JSON` must have Firestore access and FCM HTTP v1 send permission, and that Firebase Cloud Messaging API must be enabled for the project.
- Removed the Admin Orders page's extra legacy-only push call because the authenticated dispatch backend now attempts the generic push for both legacy and canonical merchant orders.

## Verification

- Backend tests: 342 total; 340 passed, 0 failed, 2 skipped.
- `npm run check`: PASS.
- `npm run static-check`: PASS.
- FCM helper tests: mocked FCM request payload and no-token handling PASS.
- Website Admin integration tests: 6 passed, 0 failed.
- Merchant App tests: 13 total; 12 passed, 0 failed, 1 skipped.
- Rider App tests: 11 total; 10 passed, 0 failed, 1 skipped.
- Merchant and Rider JSX syntax transpile checks: PASS.
- No real FCM send, physical Android/iOS notification test, browser UI, Firebase Emulator, Cloudflare staging, Android/iOS build or production test was performed.

## Required deployment configuration / remaining work

1. Confirm `FIREBASE_SERVICE_ACCOUNT_JSON` exists in the dispatch scheduler and backend Worker environments and has the required Firestore access plus FCM HTTP v1 send permission. Enable Firebase Cloud Messaging API for the project.
2. Confirm each rider app build includes correct Android `google-services.json` and iOS Firebase/APNs configuration, then register real tokens and test foreground/background/terminated notifications on both platforms.
3. Existing Rider App polling remains 12 seconds; push is an alert, not a substitute for authoritative API assignment state. If FCM is unavailable, offers may appear late.
4. Dispatch audit/history timeline, pagination and operational filters remain.
5. Existing branch and legacy Restaurant pickup GPS records still need population and validation.
6. Audit any remaining live legacy direct Firestore order creation/update paths; the old `website/food.js` file is not included by current `website/index.html` but should remain excluded or be migrated before being re-enabled.
7. Firebase Emulator/security rules tests, staging E2E, race/load tests, monitoring/recovery, Android/iOS builds, real-device verification and production deployment remain outstanding.

## Deployment

Not deployed. No production data was changed. Automatic Dispatch remains disabled unless an Admin explicitly enables it.
