# CHOLVO Phase 13U — Dispatch Job Security Hardening & Launch Readiness

## Implemented

- Added explicit server-only Firestore deny rules for `dispatchJobs/{deliveryId}` in:
  - `backend/firestore/firestore.rules.phase10`
  - `backend/firestore/firestore.rules.phase11`
  - `backend/firestore/firestore.rules.phase11-postcutover`
  - `website/firestore.rules`
- Added `dispatchJobs/d1` to the Phase 11 Emulator security test's server-only collection matrix. The test checks read and write denial for Admin, Merchant, Rider and unauthenticated clients.
- Updated the static Phase 11 rules comparison allowlist to require the new explicit deny-only collection rule.

## Verification

- Backend tests: 346 total; 344 passed, 0 failed, 2 skipped.
- `npm run check`: PASS.
- `npm run static-check`: PASS.
- Phase 11 rules test source syntax (`node --check`): PASS.
- The test run includes static structural comparison only; it does not execute Firestore rules in an Emulator.

## Emulator blocker

`npm run preflight:emulator` was run and failed preflight, so no Emulator tests were started:

- Node 22.16.0: PASS.
- Java 21: PASS.
- Firebase rules-test `node_modules`: MISSING.
- Backend rules-test package has no `package-lock.json` (reproducible install not configured).
- TCP port 8080 is already occupied; port 9199 is free.
- Required rules files and Firebase config: PASS.

Dependency installation was attempted for app and rules-test packages, but the environment did not complete installation before timeout. No dependency installation success is claimed.

## Mobile build blockers

- Customer, Merchant and Rider app folders have Capacitor config and package manifests, but none currently contains an `android/` or `ios/` native platform project.
- No app package lockfiles were found.
- App dependencies are not installed in this workspace.
- Therefore Android/iOS builds, signing, APNs/FCM platform configuration and physical-device checks remain unverified and cannot be represented as passed.

## Remaining launch blockers

1. Resolve port 8080 ownership and install pinned Firebase Emulator test dependencies; add and commit the rules-test lockfile.
2. Run both transitional and post-cutover Firestore Emulator suites and review any failures.
3. Decide and implement the secure migration of remaining legacy direct Firestore writes before enabling post-cutover rules. Current source still has legacy direct writes (for example merchant menu/order cancellation and rider diagnostics/location writes); do not switch to post-cutover rules until matching API migrations and app changes are complete.
4. Create Capacitor Android and iOS native projects for all three apps; pin dependencies, configure Firebase Android/iOS files and APNs, then build and sign.
5. Populate and verify real restaurant/branch GPS and service-area mappings.
6. Verify staging Cloudflare routes, Firebase service-account permissions and real FCM delivery.
7. Run full staging order-to-delivery E2E, concurrency/race/load, recovery and monitoring checks.
8. Production deployment and enabling Automatic Dispatch require explicit approval.

## Deployment status

Not deployed. No production Firestore rules or data were changed. Automatic Dispatch remains disabled. The new rules are source changes only until reviewed and intentionally deployed.
