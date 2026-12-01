# CHOLVO Phase 14B — Rider Registration & KYC API Migration

Date: 2026-11-28
Source baseline: `CHOLVO-phase13W-audited-phase14A-baseline.zip`
Scope: local source changes only. No production deploy, live Firebase writes, or real rider data changes.

## Changes implemented

1. Rider registration in `rider-app/src/auth.jsx` now obtains/uses the authenticated Firebase user and sends rider registration/profile fields to `POST /api/riders/me` instead of creating the rider profile and KYC document records with a client-side Firestore batch.
2. Existing incomplete-registration recovery was changed to check `GET /api/riders/me`; a rider with a pending profile can resume the KYC submission rather than trying to create a duplicate rider profile.
3. Registration photos are uploaded to private Firebase Storage under `rider-kyc/{uid}/...` with `contentType: image/jpeg` and custom metadata `ownerUid={uid}`. The app then sends only document type + Storage path to `POST /api/riders/me/verification`.
4. The backend rider registration validator now accepts a strictly allowlisted `profile` object (name, identity, address, nominee and optional contact/vehicle-related fields) and rejects unexpected fields. Validated profile fields are persisted with the canonical rider record so the registration form data is not silently dropped.
5. Added `rider-app/.env.example` documenting the production Storage bucket build variable. Staging Storage bucket is already known/configured in the app source.
6. Added regression tests for backend profile allowlisting/persistence and rider API/Storage migration guard.

## Validation

- Backend unit suite: 348 tests; 346 passed, 0 failed, 2 skipped.
- Rider app Node tests: 15 total; 14 passed, 0 failed, 1 skipped (existing test requires project folders side-by-side).
- Backend JavaScript syntax check: PASS.
- Backend static check: PASS.
- Rider `auth.jsx` JSX parse using the installed TypeScript parser: PASS.

## Not yet verified / blockers

- Full Rider app Vite production build was not run: dependencies are absent in the supplied source and `npm install` timed out in this environment. No package lock was generated.
- No Firebase Storage emulator upload test or live staging test was performed.
- Production Firebase Storage bucket is not specified in the source. Before a production build, set `VITE_FIREBASE_STORAGE_BUCKET_PRODUCTION` to the actual bucket from Firebase Console; do not guess it.
- Registration/KYC needs end-to-end staging verification with a test rider: create account, resume after partial upload, confirm private document upload, submit KYC, and confirm admin review/approval.
- Existing registration form permits non-NID document types, which are submitted as `other` to the current backend KYC contract. Admin review should inspect the actual document; extending formal document-type taxonomy is a follow-up.
- Old legacy KYC documents are not deleted or migrated by this change.

## Safety

No deployment, production Firebase configuration change, production database migration, payment action, or live customer/rider data modification was performed.

## Next work

Complete app build and staging Storage/API integration tests, then continue Phase 14C (Rider Wallet/Payment) only after KYC flow verification.
