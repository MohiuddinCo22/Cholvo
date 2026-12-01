# CHOLVO Phase 13K — Initial Dispatch Job Trigger

## Implemented

- Added `backend/functions/_shared/logistics/initial-dispatch.js` with deterministic delivery IDs (`auto_{merchantOrderId}` or `auto_{trackingNumber}`). It creates the initial `deliveries/{id}` record in `queued` state and `dispatchJobs/{id}` in `needs_candidate` state.
- The delivery and job are created in the same Firestore transaction as the order becoming dispatchable. This avoids an accepted order being committed without its first-attempt dispatch record.
- Integrated the trigger into:
  - Phase 9 merchant suborders when the merchant accepts the suborder.
  - Legacy food orders when the merchant accepts and the legacy delivery order is created.
  - Backend-created legacy parcel / Anything orders at booking creation.
- Updated the dispatch engine to process `queued` deliveries as first attempts as well as `expired` / `rejected` retry deliveries.
- Missing/inactive pickup branch or missing pickup GPS now moves the job to `waiting_admin` with a durable reason instead of leaving it in a repeatedly scanned state.
- Manual Admin dispatch reuses the deterministic queued delivery and changes its pending job to `manual_assigned`; this prevents the manual path from creating a second delivery for the same order.
- Existing scheduler already invokes timeout processing followed by `processNeedsCandidateJobs`; no scheduler source change was required.
- `autoDispatchEnabled` remains fail-closed and must be explicitly enabled by Admin. This phase does not enable it.

## Verification

- Backend tests: 331 total; 329 passed, 0 failed, 2 skipped.
- `npm run check`: PASS.
- `npm run static-check`: PASS.
- Added coverage for initial jobs on canonical merchant acceptance, legacy food acceptance, and legacy parcel booking; successful first-attempt offer from a queued delivery; and Admin manual override reusing the queued delivery.

## Scope limitations

1. This covers backend-owned order creation / acceptance paths. Legacy website or app code that writes order documents directly to Firestore bypasses these API triggers and must be migrated or separately secured before claiming complete platform coverage.
2. Rider App offer display, Accept/Reject UX and verified push notifications are not yet integrated end-to-end.
3. Admin UI/API for the waiting queue, manual retry, reassignment and dispatch history remains outstanding.
4. Candidate discovery remains capped at 100 root `riders` documents per scheduler pass and 25 dispatch jobs per pass. Pagination, indexing and load testing remain required.
5. No Firebase Emulator, live Firebase, Cloudflare staging, FCM, Android/iOS build, real-device or production deployment test was performed.
6. Cloudflare Cron runs once per minute; configured 20-second offer expiry is enforced on a watchdog pass, not at precise 20-second timing.
7. Merchant Branch GPS UI and legacy restaurant GPS population gaps remain.

## Deployment

Not deployed. No production data was changed. Auto Dispatch remains disabled unless the Admin setting is explicitly enabled.
