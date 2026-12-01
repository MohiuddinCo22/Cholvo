# CHOLVO Phase 13B — Offer Timeout Preparation (Partial Increment)

## Implemented in this increment

- Replaced the hard-coded 90-second offer expiry in `backend/functions/_shared/logistics/service.js` with a server-configured expiry.
- The delivery offer expiry now reads `config/riderSystem.offerTimeoutSeconds` (integer 10–120 seconds).
- Missing or invalid values fail safely to the agreed default of 20 seconds.
- Added three unit tests covering default timeout, configured timeout, and invalid values.

## Verification

- Backend tests: 303 total; 301 passed, 0 failed, 2 skipped.
- `npm run check`: passed.
- `npm run static-check`: passed.

## Explicitly NOT completed

This is not the Automatic Dispatch Engine and not a launch-ready dispatch system. It does not yet:

- Discover and rank eligible riders.
- Persist and advance a sequential dispatch job through multiple riders.
- Automatically move to the next rider after rejection or timeout.
- Run a reliable scheduler/Cloudflare Worker to process due timeouts.
- Provide Admin dispatch queue/history/manual override UI.
- Add Rider App offer UX or perform Firebase Emulator/staging tests.

## Architecture blockers found in the supplied source

- No dedicated Cloudflare Worker or scheduled/cron configuration exists in the supplied backend project. A 20-second expiry timestamp alone does not execute timeout processing.
- No normalized, verified pickup-coordinate/service-area contract was found across the legacy parcel, food, and merchant-order sources. Distance/ETA ranking must not be fabricated; a canonical pickup location contract or per-source mapping is needed.

## Safety

- Source was edited in a separate working copy.
- No Firebase/Cloudflare live services were contacted.
- No production deployment, secrets changes, or destructive migrations were performed.
