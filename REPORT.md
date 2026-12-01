# CHOLVO Phase 11 — Cross-App Integration Release (Rider Integration Added)

## Included projects
- `backend/` — Phase 11 backend plus Customer Food Order compatibility and Rider assignment projection.
- `customer-app/` — prior Phase 11 parcel, tracking and food-order integration.
- `merchant-app/` — prior Phase 11 food-order management integration.
- `rider-app/` — Rider operational API integration patch.

The Website/Admin project is not yet integrated into this release.

## Rider flows integrated
- Authenticated API helper using Firebase ID tokens.
- `GET /api/riders/me/assignments` for live assignments, polled every 12 seconds.
- Backend assignment projection returns only assignments for the authenticated rider and only when the source order still points to that rider (legacy orders).
- `PATCH /api/riders/me/status` for Online/Offline.
- `PUT /api/riders/me/location` for foreground GPS.
- `POST /api/deliveries/:deliveryId/decision` for accept/reject.
- `POST /api/deliveries/:deliveryId/stage` for going-to-pickup, arrived-pickup and going-to-customer.
- `POST /api/deliveries/:deliveryId/pickup` for pickup confirmation.
- `POST /api/deliveries/:deliveryId/complete` for legacy deliveries under the existing optional-proof policy.
- Rider assignment list returns a minimal order projection for the existing Rider UI, including a canonical merchant-order projection.

## Deliberately not migrated / blocked
- Rider registration and KYC upload still use the legacy Firestore flow. The Phase 11 KYC endpoint requires private Storage object paths under `rider-kyc/{uid}/...`; the current Rider App stores base64 documents in Firestore. Do not cut over KYC or apply post-cutover rules until a secure Storage upload workflow is implemented.
- FCM token registration/removal still writes `riders/{uid}.fcmToken` directly.
- Wallet and rider payment/withdrawal flows still use legacy Firestore collections.
- Diagnostics screen still includes legacy direct-write checks.
- Rider profile and system configuration remain read-only Firestore listeners for UI compatibility.
- Completed/returned history remains a read-only legacy Firestore query; canonical history API is not yet implemented.
- Canonical merchant-order delivery completion is blocked in the Rider UI until private delivery-proof capture/upload is implemented. The UI does not bypass the backend proof requirement.
- No Website/Admin integration in this package.

## Validation performed in this environment
- Backend `npm test`: **210 PASS, 0 FAIL, 2 SKIP** (212 total).
- Backend `npm run check`: PASS.
- Backend `npm run static-check`: PASS.
- Rider source parse using TypeScript transpile parser: **25/25 JS/JSX files parsed**.
- Rider API helper and utility JavaScript syntax: PASS.
- ZIP integrity checks: run after packaging.

## Not performed
- Rider Vite production build / Android APK build (project dependencies are not installed in this environment).
- Firebase Emulator tests (Emulator runtime/dependencies not available here).
- Live API tests (backend has not been deployed).
- Firebase or Cloudflare configuration changes.

## Required build configuration after staging is deployed
Set `VITE_API_BASE_STAGING` and `VITE_API_BASE_PRODUCTION` to the correct Phase 11 Cloudflare Pages Functions origin before building. Do not rely on the existing legacy default host without verifying it.

## Deployment safety
No Firebase or Cloudflare deployment was performed. No Production or Staging data/resources were modified. Original uploaded ZIP files remain unchanged.

## Website/Admin integration slice (added after Rider integration)
- Original Website/Admin source added under `website/`.
- `website/admin-api.js` added; Admin Assign Rider action now calls authenticated `POST /api/deliveries/dispatch` with an idempotency key.
- Backend validates active admin membership and rider eligibility and writes the legacy order projection.
- Admin UI's other legacy Firestore operations remain unmigrated; see `website/PHASE11-WEBSITE-ADMIN-INTEGRATION.md` for exact gaps and operational cautions.
- No deployment, Firebase/Cloudflare changes, or data changes were made.

## Website/Admin status and cancellation integration
- Added authenticated Admin status endpoint and migrated the Admin status buttons off direct Firestore writes.
- Cancellation now closes active delivery/order/rider locks atomically.
- Manual Delivered is intentionally prohibited; rider completion remains authoritative.
- See `website/PHASE11-WEBSITE-ADMIN-INTEGRATION.md` for detailed scope, limitations, and test results.
