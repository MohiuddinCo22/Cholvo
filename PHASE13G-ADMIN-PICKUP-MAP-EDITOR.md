# CHOLVO Phase 13G — Admin Pickup GPS Map Editor

## Implemented
- Added a dedicated `Pickup GPS` section to the existing Admin navigation.
- Added Leaflet/OpenStreetMap map view centered on Chattogram.
- Admin can click the map to set pickup coordinates and drag the marker to refine the pin.
- Added manual target selection for `legacy_order` (tracking number) and `merchant_branch` (branch ID).
- Added optional Service Area ID field.
- Added coordinate range checks in the UI and explicit confirmation before saving.
- Save uses `CholvoAdminApi.updatePickupLocation(...)`, which calls the Phase 13F admin-only backend endpoint. No direct Firestore write fallback was added.
- Added UI regression tests for navigation, map controls, and server-only save path.

## Important limitations
- Admin must enter the tracking number or branch document ID manually; this phase does not add a record search/list API.
- Service Area ID is manually entered; no active service-zone picker/list endpoint exists in the current source.
- Map tiles and Leaflet are loaded from public CDNs/OpenStreetMap and require internet access. If external resources are blocked, the coordinate fields remain available but the interactive map will not load.
- Existing order/merchant apps still do not automatically capture pickup GPS.
- The editor is not connected to dispatch execution. No rider offer is triggered by saving a pickup point.
- No live Firebase/Cloudflare request or deployment was performed.
