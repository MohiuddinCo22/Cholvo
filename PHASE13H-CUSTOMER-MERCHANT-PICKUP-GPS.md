# CHOLVO Phase 13H — Customer & Merchant Pickup GPS Capture

## Implemented
- Customer App `Parcel` booking now offers an explicit device-GPS capture control and submits the canonical `pickupLocation: { latitude, longitude }` with the legacy parcel request.
- Customer App `Anything` booking offers GPS capture when a pickup/shop (`from`) value is entered and sends the same canonical field.
- Merchant App manual delivery booking offers GPS capture for the pickup/shop location and stores the canonical field on the existing `orders/{trackingNumber}` document.
- Both app controls request GPS only after the user taps the button; no background location collection was introduced.
- The UI labels GPS as optional and makes clear that the user should stand at the actual pickup point. It does not geocode text addresses or silently use the customer's delivery address as pickup coordinates.
- Backend legacy parcel API now allowlists and validates the canonical pickup object, rejects out-of-range coordinates and unexpected nested keys, and persists the validated object.
- Firestore rules now permit the same strictly validated optional object for legacy Merchant App order creation.
- Added regression coverage for valid GPS and invalid/out-of-range/extra coordinate data.

## Verification
- Backend suite: 324 total, 322 passed, 0 failed, 2 skipped.
- `npm run check`: passed.
- `npm run static-check`: passed.
- ZIP integrity: checked after packaging.

## Not verified / limitations
- Customer and Merchant Vite production builds could not be run in this environment: package dependencies were not present and npm registry access timed out; offline install confirmed the packages are not cached.
- No real Android/iOS device GPS permission test, browser geolocation test, Firebase Emulator test, live Firestore test, or Cloudflare deployment was performed.
- This phase covers customer Parcel/Anything legacy bookings and Merchant manual delivery bookings. It does not yet add GPS capture/editing to Merchant Branch management or automatically inject branch pickup GPS into new catalogue/food orders.
- No automatic dispatch was activated. Existing jobs/candidate selection still need integration, and missing GPS must continue to route to Admin/manual handling.
