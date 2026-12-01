# CHOLVO Phase 13W Source Audit & Phase 14A Baseline Guard
Date: 2026-11-28

## Scope and method
- Opened and extracted the uploaded `CHOLVO-phase13W-bulk-api-migration.zip`.
- ZIP integrity check: PASS (Python `zipfile.testzip()` returned no corrupt member).
- Archive contains 672 entries under `CHOLVO-PHASE11-FOOD-INTEGRATION/`.
- Reviewed project tree, package manifests, backend API route inventory, app source paths with direct Firestore write candidates, dispatch scheduler config, Firestore/Storage rule locations, and prior phase reports.
- Executed the included backend and dependency-free app test suites listed below. This is a source/workspace audit only; no live Firebase, Cloudflare, FCM or production resources were accessed.

## 1. Projects present
- `backend/`: Cloudflare Pages Functions API, shared backend services, tests, Firestore rules/indexes, Storage rules, dispatch scheduler Worker, migration/scripts/docs.
- `customer-app/`: React + Vite + Capacitor-configured customer web app; source and Android resource artwork.
- `merchant-app/`: React + Vite + Capacitor-configured merchant app; source, branch GPS UI and tests.
- `rider-app/`: React + Vite + Capacitor-configured rider app; source, push/location diagnostics, wallet and rider UI.
- `website/`: website and Admin Dashboard, Cloudflare Functions, Admin API adapter, rules/indexes, website tests, downloadable APK files.
- A separate customer app source is present in this archive. This contradicts any assumption that the current archive has no customer app source.

## 2. Verified current baseline
### Backend
- `backend/package.json` declares Node >=20 and `jose`; backend test/check/static-check scripts are present.
- Backend API source has 52 JavaScript files under `backend/functions/api/` in this archive.
- Backend tests run now: **348 total; 346 passed; 0 failed; 2 skipped**.
- `npm run check --prefix backend`: PASS.
- `npm run static-check --prefix backend`: PASS (JSON and JavaScript syntax checks).
- Phase 13W rider push-token API and service test are present. Rider app token lifecycle calls the authenticated API helper; source-level test confirms this migrated path.
- Phase 13V rider diagnostics source uses authenticated location API and HTTP Date health endpoint; no direct Firestore SDK import/write is present in that diagnostics module.

### Other included tests run in this audit
- Website Admin dispatch integration: 8 passed.
- Merchant update tests: 9 passed, 1 skipped.
- Merchant branch GPS tests: 3 passed.
- Rider push test: 1 passed.
- Rider update tests: 9 passed, 1 skipped.
- New Phase 14A static migration guard: 2 passed.
- Combined executed tests: **378 passed, 0 failed, 4 skipped** (includes backend 346 pass/2 skip; other suites 32 pass/2 skip).
- All results above were executed in the extracted local source workspace on Node v22.16.0.

## 3. What is implemented in source (not launch-certified)
- Authenticated backend API framework and multiple canonical order, merchant, catalog, rider, admin and dispatch routes exist.
- Admin dispatch queue/settings/history/retry/manual assignment API and dashboard integration source exists.
- Dispatch candidate/offer/timeout/queue components and scheduler Worker source exist.
- Branch pickup GPS API and Merchant UI integration tests exist.
- Rider location API and push-token API migrations exist.
- Server-only dispatch job Firestore deny rules exist in several rule snapshots.
- Customer, Merchant and Rider apps have Capacitor configuration, package manifests and Android resource artwork.
- Website Admin API environment selection is configured in source for staging/production.

These source features are not evidence of successful live deployment or full end-to-end behavior.

## 4. Incomplete / legacy direct-write areas confirmed by source
- Rider registration/KYC: `rider-app/src/auth.jsx` still writes legacy rider profile and Base64 document blobs directly to Firestore.
- Rider wallet/payment: `rider-app/src/wallet.jsx` still writes `riderPayments` directly.
- Merchant menu/catalog: `merchant-app/src/Menu.jsx` still directly writes legacy `stores` / `menuItems`.
- Merchant order cancellation: `merchant-app/src/OrderCard.jsx` still directly updates legacy `orders` and `tracking`.
- Merchant registration/password reset: `merchant-app/src/Register.jsx` and `ForgotPassword.jsx` still write `merchantRequests` / `passwordResets`.
- Customer profile/address: `customer-app/src/screens/Auth.jsx` and `customer-app/src/store.jsx` still write `customers/{uid}` directly.
- Website legacy food/order flows contain direct Firestore writes (for example `website/food.js` writes customer/order/tracking records). Full website direct-write inventory needs a dedicated route-by-route review; the quick scan is not a complete semantic classification.
- Canonical profile API reads/writes `users/{uid}` while current customer app legacy profile is `customers/{uid}`. These schemas are not interchangeable without migration/dual-read and compatibility work.

## 5. Reports: claims that are not independently proven by this source audit
- Phase reports' historical test counts are historical snapshots. Current backend test execution supports 346 pass / 2 skipped for the bundled code, but does not validate every earlier phase's original environment.
- Static source tests and structural rule comparisons do **not** prove Firebase Rules behavior. Emulator rules tests were not executed here.
- Dispatch code, queue UI and scheduler files do **not** prove the complete live order-to-delivery flow. No end-to-end Firestore job claim, offer push delivery, accept/reject/timeout/retry, pickup and completion was executed in a staging environment.
- The configured Cloudflare API hostnames are source configuration only; no request was made to staging/production to verify deployed versions.
- Presence of APKs in `website/downloads/` does not prove they were built from this archive's current source or are launch-ready.

## 6. Critical launch blockers (highest priority first)
1. **Security and legacy writes:** protected KYC, wallet/payment, merchant catalog/cancellation and customer profile/address flows still have direct client writes; post-cutover rules cannot safely be enabled until each flow has a tested API migration and compatibility path.
2. **No native Android/iOS projects:** Customer, Merchant and Rider each lack `android/` and `ios/` native platform directories in this archive. `rider-app/android-src/` is resource/source material, not a generated complete native project. No native build can be certified from this source as-is.
3. **Dependency reproducibility:** the three app package manifests have no app lockfiles in the archive; dependencies are absent in this workspace. Vite builds were not run because `vite` is not installed. The rules-test package has no lockfile according to Phase 13U report.
4. **Firebase Emulator:** rules-test dependencies are absent and Phase 13U records a blocked preflight (port 8080 occupied); no actual Emulator security suite was run in this audit.
5. **Dispatch staging integration:** scheduler cron is every minute (watchdog cadence), not a precise 20-second timer. No real FCM delivery, dispatch concurrency/race test, or complete staging E2E was run.
6. **External configuration:** Firebase service account permissions, FCM HTTP v1/APNs, private Storage rules and Cloudflare staging route/secret configuration require staging verification.
7. **Real-device QA:** Android and iOS permissions, GPS, camera, push notification click/deep link, background behavior and device E2E remain unverified.

## 7. Safest development order
1. Establish repeatable dependencies/lockfiles and emulator test environment; keep deployment disabled.
2. Complete Rider Registration + KYC secure upload/API and legacy Base64 migration plan with preservation checks.
3. Implement wallet ledger/payment API with idempotency and transaction/concurrency tests; do not modify live balances.
4. Migrate merchant cancellation and catalog flows with legacy-to-canonical mapping and ownership checks.
5. Migrate customer profile/address with `customers` ↔ `users` compatibility/dual-read and ownership tests.
6. Audit and close all remaining website/app direct writes; then execute Firestore/Storage rules Emulator suites.
7. Finish dispatch integration and staging tests (including FCM, retries, race conditions and manual override).
8. Generate native projects, pin dependencies, build Android and iOS, and run real-device tests.
9. Staging E2E, monitoring/recovery/load tests; request explicit approval before any production deploy or live migration.

## 8. Phase 14A local baseline change
Added `rider-app/tests/phase13w-migration-guard.test.mjs` with two static regression tests:
- Rider diagnostics must continue to use authenticated location API / health Date endpoint and must not import Firestore or call direct write APIs.
- Rider push-token lifecycle must continue to use `riderApi.updatePushToken()` and must not import Firestore or call direct write APIs.

Guard test result: **2 passed, 0 failed**. This is a low-risk local regression guard only; it does not claim to complete the remaining business migrations.

## 9. Build/deployment status
- Customer/Merchant/Rider Vite builds: NOT RUN (Vite dependency absent; no app lockfiles in archive).
- Android APK/AAB: NOT BUILT from current source (native project directories absent).
- iOS: NOT BUILT (requires macOS/Xcode and native project).
- Emulator / live Firebase / live FCM / Cloudflare staging: NOT RUN.
- Production deployment / live data migration: NOT performed.

## 10. Archive integrity
Original uploaded ZIP SHA-256:
`e0c93981adffd11a4b6c34dfd5b88e97a4ad0d729e5281282b219981f13ad7ae`

This report is included in the audited Phase 14A baseline source archive. The final archive SHA-256 is supplied alongside the deliverable.
