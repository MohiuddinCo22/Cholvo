# CHOLVO Backend — Phase 10: Rider & Delivery Logistics

## Status

Phase 10 source implementation is present in this package. Local automated tests and JavaScript syntax checks pass. It has **not** been tested against Firebase Emulator or Staging and has **not** been deployed. No Production Firebase or Cloudflare resources were changed.

## Implemented

- Rider self-registration keyed by Firebase UID, with a pending-verification state.
- KYC document metadata submission using rider-private Storage paths; admin-only approval/rejection.
- Rider online/offline presence, gated on approved rider status.
- GPS location validation and a 3-second write throttle; presence records include a 10-minute expiry timestamp.
- Merchant-owner / authorized order-manager / admin delivery dispatch to a selected approved online rider.
- One-active-assignment guard per rider.
- Assignment offer expiry after 90 seconds, accept/reject, pickup confirmation, and delivery completion with a private proof path and recipient name.
- Customer-owned order tracking endpoint. It returns live coordinates only for accepted/picked-up deliveries when the rider is online and the last location update is no older than 120 seconds. It does not expose rider UID, phone, or identity.
- Audit events for rider registration, KYC review, online/offline, dispatch, assignment response, pickup and delivery completion.

## API contract

All routes require a valid Firebase ID token except CORS preflight.

| Method | Route | Access |
|---|---|---|
| POST | `/api/riders/me` | Authenticated user; creates own rider profile |
| POST | `/api/riders/me/verification` | Own rider profile |
| POST | `/api/admin/riders/:riderUid/verification` | Admin / super_admin |
| PATCH | `/api/riders/me/status` | Own approved rider; `{ "online": true/false }` |
| PUT | `/api/riders/me/location` | Own approved online rider; validated coordinates |
| GET | `/api/riders/me/assignments` | Own assignments |
| POST | `/api/deliveries/dispatch` | Merchant owner, `orders.manage` staff, or admin; `{ "merchantOrderId", "riderUid" }` |
| POST | `/api/deliveries/:deliveryId/decision` | Assigned rider; accept/reject |
| POST | `/api/deliveries/:deliveryId/pickup` | Assigned rider; accepted delivery only |
| POST | `/api/deliveries/:deliveryId/complete` | Assigned rider; picked-up delivery only; recipient and private proof path required |
| GET | `/api/orders/:orderId/tracking` | Owning customer or admin |

## Data model additions

- `riders/{uid}` — operational profile, status and KYC metadata.
- `riderPresence/{uid}` — online state and latest coordinates; must remain private.
- `deliveries/{deliveryId}` — merchant-order link, assigned rider, state transitions and proof metadata.
- `riderActiveAssignments/{uid}` — one-active-delivery lock.

The service account is used server-side. The candidate `firestore/firestore.rules.phase10` keeps `riderPresence`, `deliveries`, and `riderActiveAssignments` server-only while retaining the legacy rules unchanged. The candidate `storage.rules` scopes KYC to the rider/admin and delivery proof to the assigned rider, owning customer and admins. The API verifies Storage object existence, owner metadata, content type and size. These candidate rules still require Emulator and staging validation before deployment.

## Important limitations / follow-up required

- Dispatch currently assigns a selected rider; automatic nearest-rider selection, geospatial matching and batching are not implemented. An expired offer lock is now atomically reclaimed on a subsequent dispatch attempt.
- Customer tracking is an authenticated polling API, not a realtime stream. The client must poll at a sensible interval and stop polling after delivery completion.
- Location freshness is checked on read; the `expiresAt` field is informational until a Firestore TTL policy is configured. Configure TTL for `riderPresence.expiresAt` in a non-production test project first.
- KYC and proof endpoints now verify private Storage object existence, uploader metadata, content type and size using the service account. Storage Rules are included in `storage.rules`; they still require Emulator execution and staging validation before deployment.
- Delivery completion currently records recipient name and proof path; OTP/PIN confirmation, geofence checks and fraud review are not included.
- Rider earnings, COD cash custody, settlements and finance ledger postings are out of scope and must not be inferred from delivery completion.
- The older legacy Firestore rules describe a different rider schema (`approvalStatus`, `isOnline`, etc.). Phase 10 preserves those legacy rules for existing clients, adds server-only guards for the new logistics collections, and uses Admin service-account APIs for the new rider schema. Existing rider documents still require a migration/compatibility plan before production rollout.
- Firestore Emulator and Firebase Storage Rules tests are authored but not yet run. Cloudflare integration tests, staging acceptance, load tests and mobile-app integration tests have not been run.

## Local validation

```bash
npm install
npm test
npm run check
```

Current source test result after hardening: **74/74 tests pass** (including Phase 5–9 regression tests and Phase 10 tests). `npm run check` passes. Firebase Emulator / Storage Rules test suite is configured but has not been executed in this environment because the Firebase CLI and rules-test dependencies are not installed.

See `docs/phase10-security-checklist.md` for implemented controls and mandatory pre-deployment security work.
