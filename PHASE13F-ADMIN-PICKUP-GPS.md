# CHOLVO Phase 13F — Admin Pickup GPS Update API

## Implemented
- Added admin-only `PATCH /api/admin/pickup-location` for `legacy_order` and `merchant_branch` records.
- Validates latitude/longitude ranges and allowlists all request fields.
- Validates a supplied `serviceAreaId` against an existing active `serviceZones/{serviceAreaId}` document.
- Writes canonical `pickupLocation`, `serviceAreaId`, updater UID and timestamps in a Firestore transaction.
- Writes an immutable admin audit event for every successful update.
- Refuses legacy-order GPS edits after a rider/delivery has been assigned or after the order reaches a terminal state.
- Added `CholvoAdminApi.updatePickupLocation(...)` adapter; it uses the server API and has no direct Firestore fallback.
- Added five tests covering successful legacy/branch updates, role enforcement, invalid coordinates, inactive/missing service area, assigned orders and terminal orders.

## Explicit limitations
- This phase adds the secure server API and frontend API adapter, not a visible map widget or a complete Admin form. Admin UI map-pin capture/edit screen remains pending.
- Existing customer/merchant booking screens still do not capture pickup GPS; this endpoint is a controlled correction tool, not automatic location collection.
- Service area lookup assumes the documented `serviceZones/{id}` collection. Live Firestore schema and actual zone records were not available for verification.
- The endpoint is not connected to dispatch candidate selection or offer creation.

## Verification
- Backend tests: 320 total, 318 passed, 0 failed, 2 skipped.
- `npm run check`: passed.
- `npm run static-check`: passed.
- No live Firebase/Cloudflare requests; no secrets changed; no deployment performed.
