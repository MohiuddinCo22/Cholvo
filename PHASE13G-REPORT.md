# CHOLVO Phase 13G — Admin Pickup GPS Map Editor

## Delivered
- Added a dedicated `Pickup GPS` item to the Admin side navigation.
- Added an interactive Leaflet map with OpenStreetMap tiles, centered on Chattogram.
- Admin can click the map to set coordinates and drag the marker to refine the pickup pin.
- Added target type selection for legacy parcel/food order or merchant branch, with manual tracking/branch ID input.
- Added optional Service Area ID input.
- Added coordinate range validation and a confirmation step before save.
- Save calls the existing server-authoritative `CholvoAdminApi.updatePickupLocation(...)` endpoint. No direct Firestore write path was added.
- Added clearer UI messages for assigned/terminal orders and invalid service area errors.
- Added 3 regression tests for navigation, map controls and server-only save behavior.

## Verification
- Phase 13G UI tests: 3 passed.
- Full backend suite: 323 total, 321 passed, 0 failed, 2 skipped.
- `npm run check`: passed.
- `npm run static-check`: passed.
- Admin inline JavaScript `node --check`: passed.
- ZIP integrity: checked after packaging.

## Limitations / not done
- Admin must manually enter a tracking number or branch document ID; there is no record search/list API in this phase.
- Service Area ID is manual; no service-zone picker/list API exists in the current source.
- Leaflet and OpenStreetMap tiles load from public internet CDNs. If blocked, the map is unavailable; manual coordinates can still be entered.
- Customer/Merchant apps do not yet collect pickup GPS automatically.
- Saving GPS does not trigger rider selection or dispatch.
- No live Firebase/Cloudflare calls, credentials, secret changes or deployment were performed.
