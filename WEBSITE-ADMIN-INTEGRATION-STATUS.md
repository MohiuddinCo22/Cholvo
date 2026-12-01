# CHOLVO Phase 11 — Website/Admin integration (partial, staging source only)

## Completed in this slice
- Added `website/admin-api.js`, an authenticated Firebase ID-token API adapter. It fails closed when `CHOLVO_API_BASE` is absent and does not fall back to direct Firestore writes for migrated actions.
- Admin **Assign Rider** calls `POST /api/deliveries/dispatch` with an idempotency key.
- Admin **Order Status / Cancel** now calls `PATCH /api/admin/legacy-orders/{trackingNumber}/status`.
- The backend checks admin role, validates the legacy tracking number and status, and updates `orders/{trackingNumber}` plus `tracking/{trackingNumber}` in a transaction.
- Admin cancellation marks an active delivery cancelled, marks the order lock cancelled, and deletes the rider's active-assignment lock only when it points to that delivery.
- `Picked Up` requires an accepted delivery and updates delivery/order/rider lock state. `On the Way` requires a picked-up delivery. `Dropped Off` is an admin arrival marker only; the delivery remains active until the rider completion flow finishes.
- Admin cannot manually mark `Delivered`; only the rider completion endpoint may do so. This prevents the Admin UI from bypassing the delivery-proof/completion lifecycle.
- Added service tests for cancellation lock cleanup, valid status progression, drop-off marker semantics, and admin/invalid-state rejection; added route auth/CORS coverage.
- Public website and Admin layout retained; no broad UI redesign.

## Required configuration before testing
Set `window.CHOLVO_API_BASE` in the environment-specific deployment config to the origin serving the Phase 11 backend API. Do not guess this value and do not point it at Production during Staging tests. The adapter intentionally fails closed when this value is missing.

The signed-in admin account must have a matching active `adminMemberships/{uid}` record and an allowed role/custom claim (`admin` or `super_admin`) as required by the backend identity resolver. The old UI's hard-coded email check is not a substitute for backend authorization.

## Remaining Admin workflows not migrated
- Rider removal/unassignment.
- Merchant approval, blocking, and merchant list reads.
- Rider creation (legacy fallback), activation/deactivation, deletion, rider cash/payments, and legacy KYC document reads.
- Password reset requests, merchant requests, phone index maintenance.
- Banners, notifications, charges, and backup export.
- Existing legacy Firestore reads remain in several dashboard screens; this is not a full Admin migration.

## Not done / limitations
- No Firebase or Cloudflare deployment.
- No Firestore/Storage rules publication or changes.
- No Production/Staging data modified.
- No full browser, Emulator, or live API test (no configured API origin/admin membership in this source-only task).
- No Vite/browser bundle or APK build.
- No changes to `env.js` project selection or secrets.

## Status rules
- `Cancelled`: allowed from any non-terminal legacy order state; closes active delivery and releases matching locks.
- `Picked Up`: requires active delivery accepted by rider; updates delivery and lock state.
- `On the Way`: requires delivery status `picked_up`.
- `Dropped Off`: records an Admin arrival marker but does not close delivery or release locks.
- `Delivered`: disabled in Admin UI and rejected by the endpoint; rider completion must close the delivery.
- `Order Received`: only remains unchanged when order has not progressed; it is not a reset operation.

## Source checks
- Backend `npm test`: **216 PASS, 0 FAIL, 2 SKIP (218 total)**.
- Backend `npm run check`: PASS.
- Backend `npm run static-check`: PASS.
- Admin API adapter syntax: PASS.
- Inline Admin HTML JavaScript syntax: PASS.
- New Admin status service tests: 4/4 PASS.
- New Admin status route authentication/CORS tests: PASS.
- ZIP integrity: PASS.

The two skipped backend tests remain the previously documented missing `jose` runtime dependency and unavailable external Website rules source path. The route tests stub `jose` only for unauthenticated-route checks; real JWT verification is not exercised by that test.

**Operational caution:** This is a source integration slice, not a deploy-ready full Admin cutover. Keep Production unchanged. Configure and test only on dedicated Staging after admin membership and API origin are confirmed.
