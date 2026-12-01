# CHOLVO Repository Audit — 2026-11-30

Repository: `cholvobd/test`
Audited branch baseline: `main` at `beb472dd6fc8cdf0d359128ad6b56b5d26d210fb`
Audit branch: `audit/launch-readiness-2026-11-30`
Scope: read-only source inspection plus two safe repository configuration additions on the audit branch. No production or staging resources were accessed or changed.

## Executive result

The repository contains Backend, Customer App, Merchant App, Rider App and Website/Admin source. It is **not launch-ready** based on the code and deployment evidence currently available.

## Confirmed source facts

- Recursive Git tree contains 648 entries; five main project directories are present.
- Backend contains 52 API route files and extensive dispatch engine, offer timeout, admin queue/settings/history and rider KYC API source.
- Candidate planner excludes unapproved/offline riders, stale GPS, pending offers, riders at configured capacity, service-area mismatches and riders outside configured radius.
- Dispatch engine revalidates rider eligibility, active capacity and order lock inside a transaction before committing an offer.
- Admin dispatch settings allow maxActiveOrders from 1 to 20; auto-dispatch defaults disabled.
- Timeout offer expiry defaults to 20 seconds, but Cloudflare Cron configuration is `* * * * *` (one-minute cadence). The source itself documents that Cron is a watchdog and cannot guarantee a precise 20-second retry.
- Firestore REST `list()` performs one bounded query with a maximum pageSize of 100 and does not follow nextPageToken. Dispatch candidate discovery requests at most 100 riders. This is a scale limitation for a large rider pool.
- No complete `android/` or `ios/` native project directories were found for the three apps in the repository tree.
- Customer, Merchant and Rider package manifests exist, but app lockfiles were not found. Only the website rules-test package lockfile was present.
- No root `package.json` existed.
- Prior Phase 14B.1 report records remaining direct client Firestore write paths in rider wallet/payment, merchant catalog/store, merchant cancellation, customer profile/address and legacy website food ordering. Source inspection independently confirmed examples in these files.
- Firebase Emulator rules tests were not evidenced as executed. The Phase 14B.1 report says the emulator preflight was blocked.
- No live Staging or Production end-to-end test evidence was found in the supplied reports.

## Important launch blockers

1. **Rider wallet/payment:** Rider App still creates `riderPayments` documents directly. This must become a server-authoritative, idempotent ledger. Do not calculate or approve payment amounts from client-supplied values.
2. **Merchant catalog/store:** Menu/store flows still use legacy `restaurants/{uid}` and subcollection paths directly. They need ownership-checked API migration and a deliberate mapping to canonical merchant/branch/catalog records.
3. **Merchant cancellation:** Legacy order/tracking direct updates must be replaced with a transactional API that verifies merchant ownership and delivery stage.
4. **Customer profile/address:** Current Customer App uses `customers/{uid}`; canonical profile API uses `users/{uid}`. A migration/dual-read compatibility plan is required before cutover.
5. **Website food ordering:** Legacy website food/order flows still perform direct Firestore reads/writes and must be reconciled with the canonical order and merchant-order APIs.
6. **Dispatch scale and timing:** Candidate discovery is capped at 100 riders; the one-minute Cron watchdog cannot guarantee exact 20-second offer expiry/retry. This needs a scalable indexed candidate query and a suitable scheduler/queue design before a high-volume launch.
7. **Native mobile:** Capacitor configuration alone is not a generated Android/iOS app. Native projects, builds, permissions, push, GPS/background behavior and real-device QA remain.
8. **Security:** Post-cutover Firestore/Storage rules must only be enabled after all client writes have migrated and Emulator allow/deny tests pass.
9. **Environment/deployment:** Real Firebase/Cloudflare secrets, service account permissions, FCM/APNs and Storage bucket configuration must be set and tested in Staging. Never commit actual secrets.

## Additional Windows developer workflow changes

A cross-platform command runner and Windows testing guide were added on this audit branch:

- Root `npm run install:all` installs dependencies separately for Backend, Customer App, Merchant App and Rider App.
- Root `npm test` runs the currently configured Backend, Merchant App and Rider App unit tests. Customer App currently has no dedicated unit-test files.
- Root `npm run check` runs Backend JavaScript syntax and static checks without Bash, `find`, or `xargs`.
- Root `npm run build` builds Customer, Merchant and Rider apps.
- Root `npm run test:emulator` invokes the Backend Firestore/Storage rules Emulator suite after its separate dependencies are installed.
- Backend source/static-check scripts were replaced with Node.js scripts for Windows compatibility.
- Merchant and Rider package manifests now expose their existing Node test files through an `npm test` script.
- `WINDOWS-TESTING.md` documents the Windows 11 command sequence.
- `.github/workflows/quality-check.yml` runs install, tests, static checks and app builds on pull requests / manual dispatch.

These scripts have been source-reviewed but **have not yet been executed** in this audit environment. CI status must be checked after GitHub Actions runs.

## Changes made on this audit branch only

1. Added repository-root `.gitignore` for dependency folders, build output, local environment files and secrets. It explicitly allows safe `.env.example` and `.dev.vars.example` templates while excluding real `.dev.vars` files.
2. Added `backend/.dev.vars.example` with placeholder-only Firebase/Cloudflare variable names. It contains no real credentials.
3. No application source, Firebase rules, production config, customer/rider data or deployment resources were modified.

## Validation status

- Repository tree and listed source files were inspected through GitHub.
- The current code was **not executed** through the GitHub connector. Therefore no fresh `npm test`, `npm run build`, Emulator, Staging or device test is claimed by this audit.
- Previous phase report test counts are historical evidence only, not a fresh run of this branch.

## Recommended completion order

1. Reproducible dependency install and generate/commit lockfiles for all three apps and rules tests.
2. Run Backend tests/static checks and Customer/Merchant/Rider production builds on Windows 11.
3. Migrate rider wallet/payment to server-authoritative ledger with idempotency/concurrency tests.
4. Migrate Merchant catalog, store, cancellation and registration flows to APIs.
5. Migrate Customer profile/address with safe `customers` to `users` compatibility.
6. Migrate Website food ordering and eliminate protected direct client writes.
7. Complete scalable dispatch candidate selection and reliable offer timeout scheduling.
8. Run Firestore/Storage Emulator security suites.
9. Configure and run complete Staging E2E for registration/KYC, food ordering, merchant acceptance, dispatch offer/timeout/retry, rider pickup/delivery, payment and admin override.
10. Generate Android/iOS projects, build and test on real devices. Production rollout requires a separate explicit approval.

## Release boundary

This audit branch is not a Production release. Do not merge/deploy or enable auto-dispatch against real orders until the above security, integration and operational blockers are cleared.
