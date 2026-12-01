# CHOLVO Customer App — Phase 11 Integration Patch

## Included changes

1. `src/screens/Parcel.jsx`
   - Parcel booking calls authenticated `POST /api/legacy/parcels`.
   - Sends Firebase ID token and `Idempotency-Key`.
   - Retains the same request key while retrying an unchanged form and clears it when a form field changes.

2. `src/screens/Anything.jsx`
   - "Order Anything" no longer writes `orders/{tn}` and `tracking/{tn}` directly from the client.
   - Uses `POST /api/legacy/parcels` with `type: order`, the legacy tracking number, address, product details and media metadata.
   - Keeps a stable tracking number and idempotency key across retries of the same submission.
   - Existing media upload still uses the existing `/api/media` endpoint.

3. `src/data.js`
   - Customer tracking no longer subscribes directly to public `tracking/{tn}` documents.
   - Fetches owner-scoped status through `GET /api/orders/{trackingNumber}/tracking` with a Firebase ID token.
   - Refreshes every 20 seconds and retains last-known status on transient failures.
   - Existing food-order reads remain on the legacy `foodOrders` collection; those are not migrated by this patch.

4. `src/api.js`
   - Adds authenticated `getCholvoApi()` for Phase 11 owner-scoped GET endpoints.

## API deployment dependency

The app's `API_BASE` still resolves from `VITE_API_BASE_STAGING` / `VITE_API_BASE_PRODUCTION`, with existing legacy defaults as fallback. The Phase 11 backend has not been deployed or verified at those hosts. Do not assume the currently configured host serves the Phase 11 routes. Set a build-time API origin only after the Phase 11 staging deployment has been verified.

## Validation performed

- `node --check src/api.js`: PASS.
- `node --check src/data.js`: PASS.
- TypeScript JSX parser/transpilation check for `src/screens/Anything.jsx`: PASS.
- TypeScript JSX parser/transpilation check for `src/screens/Parcel.jsx`: PASS.
- Search for direct Customer App writes/listeners to `orders` and `tracking`: no matches in `src/` after this patch.
- Backend Phase 11 `npm test`: 197 PASS, 0 FAIL, 2 SKIP (199 total).

## Not yet validated / remaining

- Full Customer App Vite production build was not run because dependencies are not installed in this environment; no claim of a successful app build is made.
- Firebase Emulator and deployed API integration tests have not been run.
- Food ordering and food-order cancellation still use the existing legacy `foodOrders` client workflow; no compatible customer-facing cancellation endpoint is present in the inspected Phase 11 API.
- Customer support/config and catalog reads remain direct Firestore reads by design for now and require a later rules/read-permission review.
- No Firebase, Cloudflare, production or staging resource was changed; nothing was deployed.
