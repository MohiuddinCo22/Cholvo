# CHOLVO Phase 13A — Multi-Active Rider Assignments & Dispatch Settings

## Scope completed in this increment

- Replaced the one-delivery-only rider assignment lock behavior with a backward-compatible assignment index at `riderActiveAssignments/{riderUid}`.
- New index shape: `schemaVersion: 2`, `assignments: { [deliveryId]: assignment }`, and `activeCount`.
- Legacy `deliveryId` and `status` fields remain mirrored to the first live assignment so older readers continue to function.
- Dispatch checks `config/riderSystem.maxActiveOrders` (valid range 1–20; default 1) transactionally before adding an assignment.
- Accept, reject, pickup, completion, and Admin legacy-order status/cancel paths update or release only the matching assignment entry.
- Rider Admin block/deactivate/archive checks now enumerate all active delivery assignments instead of only the legacy single `deliveryId` field.
- Added Admin-only `GET/PATCH /api/admin/dispatch/settings` for `autoDispatchEnabled`, `maxActiveOrders`, `offerTimeoutSeconds`, and `dispatchRadiusKm`, with validation and audit logging.
- Defaults: auto dispatch disabled, max active orders 1, offer timeout 20 seconds, dispatch radius 10 km.

## Verification

- Backend unit tests: 300 total, 298 passed, 0 failed, 2 skipped.
- JavaScript syntax check: passed.
- Static check: passed.
- New tests cover configurable capacity, capacity enforcement, legacy assignment mirror, selective release on rejection, Admin-only settings, validation, partial updates, and audit logs.

## Not completed yet

- Automatic dispatch candidate discovery/ranking and sequential offers.
- Durable dispatch job queue and reliable timeout processing/scheduler. A 20-second setting exists but no worker/scheduler is implemented in this increment.
- Admin dispatch queue/history UI and manual override integration.
- Rider App offer UX changes and full end-to-end tests.
- Firebase Emulator/staging tests and production deployment.
- iOS build readiness (Customer, Rider and Merchant apps) remains a separate launch requirement.

## Compatibility / rollout notes

- Existing single-assignment documents are read as a one-entry legacy index and are upgraded when a write occurs.
- Do not deploy this increment until the full Phase 13 engine, Firestore rules review, migration/rollback review, Emulator tests and staging validation are complete.
- No live Firebase/Cloudflare services were contacted and no production deployment was performed.
