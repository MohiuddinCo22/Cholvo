# CHOLVO Phase 13I — Branch GPS API + Legacy Food Pickup Propagation

## Implemented

- Added merchant-scoped `PATCH /api/merchants/{merchantId}/branches/{branchId}`.
- Branch GPS updates are limited to the owning merchant or active staff with `branch.manage` permission.
- The endpoint validates exact coordinate keys and geographic ranges, verifies branch ownership, rejects inactive branches, and validates a supplied service-area ID against an existing active `serviceZones/{id}` record.
- Successful updates persist canonical `pickupLocation`, `serviceAreaId`, updater UID/timestamp, and an immutable audit event.
- Legacy Customer App food-order creation now copies only valid canonical `pickupLocation` and `serviceAreaId` from the trusted restaurant document. Client-submitted GPS is not accepted.
- When a merchant accepts a legacy food order, the bridge copies the trusted pickup GPS/service-area fields onto `orders/{trackingNumber}` so the existing legacy dispatch pickup resolver can read them.
- Missing or invalid restaurant GPS remains absent; the system does not geocode or infer coordinates from the restaurant address.

## Verification

- Backend tests: 326 total; 324 passed; 0 failed; 2 skipped.
- `npm run check`: PASS.
- `npm run static-check`: PASS.
- ZIP integrity: verified after packaging.

## Not completed / limitations

- Merchant App branch-management screen does not yet expose this new PATCH endpoint. The endpoint is available for a future UI increment or controlled API client.
- Existing restaurant documents need verified `pickupLocation` and optional `serviceAreaId` populated by an authorized process; this phase does not migrate or geocode old records.
- No separate merchant UI exists yet to maintain legacy `restaurants/{id}` pickup GPS.
- Customer/Merchant Vite builds, Android/iOS builds, real-device checks, Firebase Emulator tests, live Firebase/Cloudflare tests, and production deployment were not performed.
- This does not connect the candidate planner to Firestore dispatch-job claiming or activate Automatic Dispatch.
