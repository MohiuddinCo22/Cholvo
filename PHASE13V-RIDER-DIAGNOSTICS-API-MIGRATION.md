# CHOLVO Phase 13V — Rider Diagnostics Server API Migration

## Implemented

- Removed direct Firestore SDK reads/writes from `rider-app/src/diagnostics.jsx`.
- Rider live-location diagnostic now calls the authenticated `PUT /api/riders/me/location` API through the existing `riderApi.updateLocation()` helper.
- Device clock diagnostic now reads the HTTP `Date` response header from `/api/health`; it no longer writes a timestamp to `riders/{uid}` just to test clock skew.
- This preserves the backend's approved/online rider checks, server timestamp, presence record, expiry, and location rate limit.

## Verification

- Backend unit tests: 346 total; 344 passed, 0 failed, 2 skipped.
- Backend `npm run check`: PASS.
- Backend `npm run static-check`: PASS.
- Targeted source assertions: PASS (no Firestore import or direct write in rider diagnostics; authenticated location API used; server Date header used).

## Not verified

- Rider JSX/Vite build could not be run because app dependencies are not installed in this workspace and dependency installation timed out.
- Firebase Emulator suite remains blocked: rules-test dependencies are absent, no lockfile is present, and port 8080 is occupied. No Emulator result is claimed.
- Android/iOS native builds and physical-device tests remain outstanding.
- No production deployment or live Firebase/FCM change was made.

## Next security migration candidates (not changed in this phase)

- Rider registration/KYC document writes in `rider-app/src/auth.jsx`.
- Rider payment submission in `rider-app/src/wallet.jsx`.
- FCM token writes in `rider-app/src/push.js` and token cleanup in `rider-app/src/util.js`.
- Merchant cancellation writes in `merchant-app/src/OrderCard.jsx`.
- Merchant menu/catalogue writes in `merchant-app/src/Menu.jsx`.
- Merchant registration request and password reset writes.
- Customer profile/address writes.

These must be migrated endpoint-by-endpoint with matching authorization, validation, idempotency, and tests before post-cutover Firestore rules can safely be enabled.
