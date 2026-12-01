# CHOLVO Phase 13O — Admin Dispatch Actions

## Implemented

- Extended the Admin Dispatch Queue with server-authoritative manual assignment for both legacy tracking-number orders and canonical merchant suborders. Both actions use the existing authenticated `/api/deliveries/dispatch` transaction and idempotency key; the UI does not write rider assignment fields directly.
- Added Admin-only `POST /api/admin/dispatch/{deliveryId}/retry` for jobs in `waiting_admin` state.
- Retry validates delivery lifecycle, source order readiness, active/owned pickup branch, valid pickup GPS and conflicting order locks before returning the job to `needs_candidate`.
- Retry requests are audit logged. Jobs blocked by missing pickup GPS or inactive/mismatched pickup branches do not show an automatic retry button; the pickup data must be fixed first.
- Queue cards now include available-rider selection and manual assignment, plus retry where appropriate.
- The previous Phase 13M settings controls and queue visibility remain. Automatic Dispatch is still disabled by default and is not enabled by this work.

## Verification

- Backend tests: 338 total; 336 passed, 0 failed, 2 skipped.
- `npm run check`: PASS.
- `npm run static-check`: PASS.
- Website Admin integration tests: 5 passed, 0 failed.
- Merchant App tests: 12 total; 11 passed, 0 failed, 1 skipped.
- Merchant and Rider JSX syntax transpile checks: PASS.
- No browser UI, Firebase Emulator, live Firebase, Cloudflare staging, Android/iOS build, physical-device or production test was performed.

## Remaining work

1. Dispatch audit/history timeline, pagination and richer operational filters.
2. Verify the new Admin queue controls in a real Admin session against a staging backend, including simultaneous manual assignment vs scheduler races.
3. Verify the Merchant Branch GPS UI in Android/iOS builds and populate historical branch GPS records.
4. Audit and migrate old website direct Firestore order-creation paths so all dispatchable orders receive durable jobs.
5. Implement/verify server-side FCM sending and timely Rider App notification delivery; the Rider App still polls every 12 seconds.
6. Legacy Restaurant GPS population and Admin maintenance UI.
7. Firebase Emulator/security rules tests, staging E2E, load/race tests, monitoring/recovery and production deployment.

## Deployment

Not deployed. No production data was changed. Auto Dispatch remains disabled unless an Admin explicitly enables it.
