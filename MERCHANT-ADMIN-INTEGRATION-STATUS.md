# CHOLVO — Merchant Admin Integration (Phase 11)

Date: 2026-11-26

## Delivered in this package
- Admin merchant block/unblock now uses authenticated Backend API instead of a direct Firestore write.
- Legacy merchant registration approve/reject now uses Backend API. Approval creates the legacy merchant Firestore profile and updates the request in one transaction after the existing secondary Firebase Auth app creates the login.
- Canonical merchant verification review endpoint supports approve/reject for `verification_submitted` merchants.
- Canonical merchant block/unblock maps to `suspended` / `active`; reactivation requires `verification.status === "approved"`.
- All operations require `admin` or `super_admin` and create redacted `adminAuditLogs` entries.
- Merchant/request lists remain read-only Firestore queries in the legacy Admin UI.

## API routes
- `PATCH /api/admin/merchants/{merchantId}/status`
- `POST /api/admin/merchant-requests/{requestId}/decision`
- `POST /api/admin/merchants/{merchantId}/verification`

## Validation results
- Backend tests: **228 PASS, 0 FAIL, 2 SKIP (230 total)**.
- New merchant-admin service tests: **6 PASS**.
- New route authentication/CORS checks: **6 PASS** (3 routes × unauthenticated + disallowed-origin preflight).
- Backend syntax check: PASS.
- Backend static check: PASS.
- `website/admin-api.js` syntax check: PASS.
- ZIP integrity: verified after packaging.

The two skipped tests remain the pre-existing real-JWT/dependency and website-rules source-path checks; they are not failures.

## Known limitation — legacy merchant Auth account provisioning
The Admin UI still creates the Firebase Authentication account through its secondary Firebase app. Backend then creates the merchant Firestore profile and approves the registration request transactionally. If the Backend call fails after Auth account creation, an orphan Auth account may remain; it needs manual reconciliation. This patch does not introduce Firebase Admin Auth credentials into Cloudflare Workers.

## Not included / not verified
- No deployment to Firebase, Cloudflare, Staging, or Production.
- No live API or Firebase Emulator tests.
- Legacy password-reset approvals and deletions still use Firestore directly.
- Rider management, rider wallet/payments, notifications, banner, delivery charges/config, and several other Admin writes remain to be migrated.
- Website/Admin build and browser end-to-end test not run.
