# CHOLVO Phase 13J — Retry Dispatch Engine

## Scope implemented

- Added `functions/_shared/logistics/dispatch-engine.js` to advance durable `dispatchJobs` in `needs_candidate` state.
- Timeout and rider-rejection outcomes now produce/update a durable retry job. A rider who timed out or rejected is excluded from the current retry cycle.
- Scheduler now runs the timeout watchdog first, then processes retry jobs.
- Candidate ranking reuses the Phase 13D planner: active/approved and online rider, fresh GPS (maximum 120 seconds), no existing pending offer, configurable active-order capacity, service-area match, dispatch radius, distance/workload/fairness ordering.
- Before an offer is committed, the engine transactionally re-reads the job, delivery, source order, branch (for merchant orders), rider, rider presence, active-assignment index, order lock and settings. It fails closed when state or eligibility has changed.
- Successful retry creates/updates the delivery offer, order lock, rider active-assignment index and dispatch job state; legacy orders receive the existing rider assignment projection.
- If no candidate is eligible, the job moves to `waiting_admin`; no fake rider assignment is created.
- Auto dispatch remains disabled unless `config/riderSystem.autoDispatchEnabled === true`.

## Verification

- Backend tests: 329 total; 327 passed, 0 failed, 2 skipped.
- `npm run check`: PASS.
- `npm run static-check`: PASS.
- Added Phase 13J tests for disabled-auto-dispatch fail-closed behavior, Admin-queue fallback, and a successful transactionally revalidated retry offer.

## Important limitations / not production-ready

1. This phase processes retry jobs only. A new-order trigger that creates the first `dispatchJobs` record and invokes the first offer is not implemented.
2. The Rider App has not yet been updated to display/notify/respond to automatic offers as a verified end-to-end flow. No push notification delivery was tested.
3. Admin UI/API for `waiting_admin` queue, retry, reassignment, and dispatch history is not implemented in this phase.
4. Rider discovery is currently capped at 100 root `riders` documents per scheduler pass; job processing is capped at 25 per pass. Firestore pagination/index/load testing is still required before production scale.
5. No Firebase Emulator, live Firebase, Cloudflare staging, Android/iOS build, real-device, FCM, or production deployment test was performed.
6. Existing Merchant Branch GPS UI and legacy restaurant GPS population gaps remain from Phase 13I.
7. Cloudflare Cron runs once per minute. The configured 20-second offer expiry is enforced when a watchdog pass runs; it is not a precise 20-second scheduler.

## Deployment status

Not deployed. No production data was changed. `autoDispatchEnabled` default remains `false`.
