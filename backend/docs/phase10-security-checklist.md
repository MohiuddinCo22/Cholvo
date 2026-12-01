# Phase 10 Security Review Checklist

## Implemented in application code

- Firebase ID token authentication inherited from the shared Phase 5–9 handler.
- Rider profile keyed by authenticated UID; client cannot choose another rider UID.
- Admin-only KYC decision; only submitted KYC can be reviewed.
- Rider can only change their own online state and location.
- Unapproved/offline riders cannot publish location.
- Coordinate ranges and metadata bounds are validated; GPS updates are throttled.
- Dispatch requires merchant ownership / `orders.manage` / admin and an accepted merchant order.
- Rider must be active, online and have no current assignment.
- Rider can only accept/reject/advance their own assigned delivery.
- Pickup and delivery transitions are state-gated.
- Customer tracking checks parent order ownership and omits rider identity/contact data.
- Tracking returns coordinates only while online and location age is at most 120 seconds.
- Audit metadata excludes raw KYC documents, coordinates, customer address and phone.
- Server verifies Storage object existence, expected owner metadata, content type and maximum size before accepting KYC/proof paths.
- Storage Rules scope KYC to rider/admin and delivery proof to assigned rider, owning customer and admins; writes are restricted to the expected uploader and lifecycle state.
- Firestore client rules deny direct reads/writes to `riderPresence`, `deliveries` and `riderActiveAssignments`.
- Expired offered assignments can be atomically expired and reassigned during the next dispatch request.

## Must be completed before staging / production

- Review the active Firestore rules. New logistics collections should be server-only unless a specific, tested direct-client rule is approved.
- Execute Emulator rules tests for rider, merchant, customer, admin and unauthenticated identities, including the new Storage Rules tests.
- Add Firebase Storage rules and tests for `rider-kyc/{uid}/...` and `delivery-proof/{deliveryId}/...`.
- Validate Storage Rules and server-side object metadata checks against Firebase Emulator and a non-production staging bucket.
- Decide and document location consent, purpose limitation, retention, deletion and legal basis.
- Configure and validate Firestore TTL for presence records; do not assume `expiresAt` alone deletes data.
- Add server-side request rate limiting at the edge (per UID/IP) in addition to the 3-second GPS throttle; the 3-second Firestore throttle alone is not a complete edge rate limiter.
- Add dispatch contention, replay, expiry, stale location and multi-region tests.
- Add customer tracking polling limits and caching policy (`Cache-Control: no-store` is already inherited by the API response).
- Review Cloudflare logs to ensure authorization headers, precise coordinates, KYC paths and proof paths are never logged.
