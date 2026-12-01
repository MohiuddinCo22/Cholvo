# CHOLVO Phase 14B.1 — Source Audit & Rider Registration Recovery Hardening

Date: 2026-11-28  
Input archive: `CHOLVO-phase14B-rider-registration-kyc-api-migration.zip`  
Input report: `CHOLVO-PHASE14B-RIDER-REGISTRATION-KYC-REPORT.md`  
Input archive SHA-256: `5163de54e6545dca7a1e11fe51d939ff7e9b60138e15186d30f16e2609f13550`

## 1. Scope and safety

- Extracted and audited the supplied Phase 14B source archive (669 archive entries before this phase's changes; approximately 20.9 MB uncompressed).
- ZIP integrity check passed (`ZipFile.testzip()` returned no corrupt member).
- The separately uploaded Phase 14B report is byte-for-byte identical to the copy inside the ZIP.
- The separately referenced Phase 13W source ZIP was not present in the upload set. Therefore a complete Phase 13W-to-14B file diff and independent verification of historical changes could not be performed.
- This work is local source-only. No deployment, live Firebase reads/writes, production configuration change, database migration, payment action, or real rider/customer data modification was performed.

## 2. Verified source state

Projects present: `backend/`, `customer-app/`, `merchant-app/`, `rider-app/`, and `website/`.

Phase 14B rider registration/KYC implementation is present in source:
- Rider registration uses authenticated `POST /api/riders/me`.
- Existing rider status is read through `GET /api/riders/me`.
- KYC metadata is submitted through `POST /api/riders/me/verification`.
- Registration images are uploaded under `rider-kyc/{uid}/...` with `ownerUid` metadata.
- Backend validates an allowlisted registration profile and verifies Storage object ownership, MIME type, and size.
- Staging Storage bucket is present in app source. Production Storage bucket remains a build-time configuration requirement and is not supplied as a real value.

## 3. Audit finding fixed in Phase 14B.1

The Phase 14B recovery claim was incomplete: after an interrupted registration, the Firebase user remained signed in, but the app's in-memory `hold` state reset on restart. The Rider App could then show only the pending/not-a-rider gate and not reopen the registration form.

Changes made:
1. On Firebase auth restoration, the Rider App now checks `GET /api/riders/me`.
2. A missing rider profile (HTTP 404), `pending_verification`, or `rejected` status routes the signed-in user back to the registration form.
3. `verification_submitted`, `active`, and blocked/suspended states do not route back into registration.
4. The registration form reuses the existing authenticated Firebase user during recovery instead of trying to create/sign in to the account again.
5. Password fields are hidden and password validation is skipped when an authenticated user already exists.
6. A pure recovery-status helper and regression tests were added.

Files changed:
- `rider-app/src/App.jsx`
- `rider-app/src/auth.jsx`
- `rider-app/src/registrationRecovery.js` (new)
- `rider-app/tests/phase14b-registration-api.test.mjs`

This is source-level recovery hardening. It has not yet been verified with a real Firebase Auth session, Storage upload, or staging API.

## 4. Independently executed validation

| Test group | Tests | Passed | Failed | Skipped |
|---|---:|---:|---:|---:|
| Backend | 348 | 346 | 0 | 2 |
| Rider App | 18 | 17 | 0 | 1 |
| Merchant App | 13 | 12 | 0 | 1 |
| Website Admin | 8 | 8 | 0 | 0 |
| **Total** | **387** | **383** | **0** | **4** |

Additional checks:
- Backend `npm run check`: PASS.
- Backend `npm run static-check`: PASS.
- TypeScript parser JSX parse for `rider-app/src/App.jsx` and `rider-app/src/auth.jsx`: PASS.
- Rider Vite production build attempted: BLOCKED (`vite: not found`; app dependencies are absent).
- Firebase Emulator preflight: BLOCKED. `backend/rules-tests/node_modules` is absent, `backend/rules-tests/package-lock.json` is absent, and port 8080 is already in use. Emulator suite was not run.

## 5. Remaining incomplete work / direct client writes

Source scan confirms remaining legacy Firestore write paths:
- Rider wallet/payment: `rider-app/src/wallet.jsx` writes `riderPayments` directly.
- Merchant catalog/store/menu: `merchant-app/src/Menu.jsx` writes legacy store/menu records directly.
- Merchant order cancellation: `merchant-app/src/OrderCard.jsx` writes legacy `orders` and `tracking` directly.
- Merchant registration/password reset: `merchant-app/src/Register.jsx` and `merchant-app/src/ForgotPassword.jsx` write legacy request records directly.
- Customer profile/address: `customer-app/src/screens/Auth.jsx` and `customer-app/src/store.jsx` write `customers/{uid}` directly.
- Website food/order/menu: `website/food.js` retains legacy direct Firestore writes.

These paths require dedicated API/schema/ownership/idempotency/compatibility migrations. They were not changed in Phase 14B.1.

## 6. Launch blockers (not cleared)

1. Complete KYC staging E2E: account creation, interrupted upload, resume after restart, private Storage upload, KYC submission, and Admin review/approval.
2. Supply the actual production Firebase Storage bucket before production Rider build; the source contains only a placeholder build variable for production.
3. Install dependencies reproducibly and create/verify app lockfiles; app builds have not passed.
4. Resolve Emulator preflight blockers and run Firestore + Storage security rule suites.
5. Migrate remaining protected direct client writes listed above before post-cutover security rules are enabled.
6. Build Android/iOS native projects and perform real-device tests. `android/` and `ios/` directories are absent for Customer, Merchant, and Rider; `rider-app/android-src/` is resource/source material, not a complete native project.
7. Complete Rider Wallet/Payment with a server-calculated ledger, idempotency, and transaction/concurrency tests before beginning Phase 14C rollout.
8. Complete dispatch staging E2E, FCM, scheduler, retry/race/load/recovery tests, and device QA.
9. Preserve and plan migration of legacy KYC evidence; old legacy KYC records were not migrated or deleted.
10. Formalize Passport/Birth Certificate document taxonomy; current non-NID types are represented as `other` in the KYC API contract.

## 7. Deployment status

- Production deploy: NOT performed.
- Staging deploy or live staging test: NOT performed.
- Firebase Emulator security suite: NOT run.
- Android APK/AAB from current source: NOT built.
- iOS build: NOT built.
- Live rider/customer data changes: NONE.

## 8. Recommended next sequence

1. Complete controlled dependency installation, lockfiles, and all three web app production builds.
2. Run Rider KYC staging E2E using a dedicated test rider and verify the Phase 14B.1 restart recovery on a real session/device.
3. Only after KYC passes, begin the dedicated Rider Wallet/Payment API and ledger phase (Phase 14C).
4. Continue Merchant, Customer, and Website legacy write migrations, then run Emulator rules tests and native/device QA.
5. Obtain explicit approval before any production deployment or live migration.
