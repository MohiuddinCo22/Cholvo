# CHOLVO Phase 13H Report

Phase 13H adds user-initiated pickup GPS capture to the Customer App's Parcel and Anything flows and the Merchant App's manual delivery booking flow. The canonical object is `{ latitude, longitude }` under `pickupLocation`.

Backend legacy parcel validation now accepts only numeric latitude/longitude in geographic ranges and rejects extra nested keys. Firestore rules were updated to permit the same optional, validated object on Merchant App legacy order creation.

## Test result
- Backend tests: 324 total; 322 passed; 0 failed; 2 skipped.
- `npm run check`: PASS.
- `npm run static-check`: PASS.
- ZIP integrity: PASS.

## Important limitations
- Customer/Merchant Vite builds were not run because npm dependencies were unavailable and registry installation timed out.
- No real-device, Firebase Emulator, live Firebase, Cloudflare, or production tests/deployment were performed.
- Merchant Branch management and catalogue/food branch pickup GPS remain for a later phase.
- This does not activate Automatic Dispatch.
