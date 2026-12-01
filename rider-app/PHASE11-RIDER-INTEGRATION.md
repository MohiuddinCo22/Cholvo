# CHOLVO Rider App — Phase 11 Integration Patch

## Integrated in this patch

- Authenticated API helper obtains a Firebase ID token for every backend request.
- Rider availability uses `PATCH /api/riders/me/status`.
- Rider foreground GPS uses `PUT /api/riders/me/location`; the backend enforces active rider status, online state and server-side rate limiting.
- Active assignments are loaded from `GET /api/riders/me/assignments` (12-second polling). The backend returns a rider-scoped, sanitized order projection.
- Offer accept/reject uses `POST /api/deliveries/:deliveryId/decision`.
- Progress uses `POST /api/deliveries/:deliveryId/stage`, pickup uses `/pickup`, and legacy completion uses `/complete`.
- The backend verifies the authenticated rider is the assignment owner and, for legacy orders, that the legacy order still names that rider before returning details.

## Deliberately not migrated yet

- New rider registration and document submission still use the legacy Firestore flow. Phase 11 KYC requires private Storage paths (`rider-kyc/{uid}/...`), while this app currently stores base64 document data under `riders/{uid}/docs`. Implement a secure upload flow before changing registration/KYC.
- FCM token registration/removal still writes `riders/{uid}.fcmToken`.
- Wallet and rider payment/withdrawal screens still use legacy Firestore collections.
- Diagnostics still contains legacy direct-write diagnostics.
- Completed/returned history remains a read-only legacy Firestore query.
- Canonical merchant-order delivery completion requires private delivery-proof upload. This app does not yet capture/upload proof, so completion is blocked for canonical assignments rather than bypassing backend validation. Legacy orders can complete under the existing optional-proof policy.
- Profile and system configuration remain read-only Firestore listeners for display compatibility.

## Configuration

Set `VITE_API_BASE_STAGING` and `VITE_API_BASE_PRODUCTION` to the verified Phase 11 Cloudflare Pages Functions origin at build time. The backend has not been deployed by this patch.

## Validation

Backend tests and static/syntax checks are run in the supplied integration workspace. Rider JS/JSX source parsing passed. Full Rider Android build, Firebase Emulator tests and live API tests remain outstanding.
