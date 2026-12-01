# CHOLVO Phase 13E — Canonical Pickup Location Contract

## Added
- Canonical dispatch pickup record: `pickupLocation: { latitude, longitude }` plus optional `serviceAreaId`.
- `resolveDispatchPickup()` resolves merchant orders only from the selected branch's canonical fields and legacy orders only from the legacy order's explicit canonical fields.
- Address strings (`pickup`, `from`, branch `address`) are never geocoded or treated as GPS.
- `createMerchantBranch()` now accepts optional validated `pickupLocation` and `serviceAreaId`. Existing branches remain backward-compatible; they simply remain ineligible for automatic dispatch until coordinates are supplied.
- Four tests cover merchant branch mapping, legacy mapping, fail-closed address-only records, unsupported sources and invalid coordinates.

## Current limitations
- Existing legacy parcel/food booking forms still collect pickup addresses as text. This phase does not yet add a map pin/GPS capture flow to those apps or persist canonical GPS on those legacy orders.
- Existing branch management UI does not yet collect/edit the optional GPS/service-area fields.
- No Firestore migration, rider query, job claim, offer creation, sequential retry, or automatic dispatch activation is included.
- The resolver is a tested integration boundary; it is not yet wired into the dispatch worker.

## Verification
- Backend tests: 315 total, 313 passed, 0 failed, 2 skipped.
- `npm run check`: passed.
- `npm run static-check`: passed.
- No live Firebase/Cloudflare calls; no deployment or secrets changed.

## Next
Phase 13F should add trusted map-pin capture and admin editing for legacy pickup and merchant branch coordinates, validate service-area IDs against configured service areas, and persist the canonical fields server-side. Only after that should the candidate planner be wired to Firestore job claiming and sequential offers.
