# CHOLVO Phase 11 — Merchant Admin API integration

## Scope
This patch moves merchant block/unblock, legacy merchant registration approve/reject, and canonical merchant verification review writes from the Admin Dashboard to authenticated Backend API endpoints. Merchant and request lists remain read-only Firestore queries in the existing UI.

## Endpoints
- `PATCH /api/admin/merchants/{merchantId}/status` — `{ "blocked": true|false }`; handles legacy `blocked` and canonical `status` shapes, fail-closed for canonical reactivation without approved verification.
- `POST /api/admin/merchant-requests/{requestId}/decision` — `{ "decision": "reject" }` or `{ "decision": "approve", "merchantUid": "..." }`; transactionally creates the legacy merchant record and updates the request on approval.
- `POST /api/admin/merchants/{merchantId}/verification` — `{ "decision": "approve"|"reject" }`; reviews only canonical merchants in `verification_submitted`.

All routes use Firebase ID-token authentication via `withUser`, require `admin` or `super_admin`, and write redacted admin audit events.

## Important operational boundary
For legacy registration approval, the existing Admin UI still creates the Firebase Authentication account using its secondary Firebase app. The Backend API then transactionally creates the Firestore merchant profile and approves the registration request. If that API call fails after Auth account creation, the Auth account may remain without a merchant profile and must be reconciled manually; this patch does not use Firebase Admin Auth from the Worker.

## Validation
- Backend unit suite: 222 passed, 0 failed, 2 skipped (224 total).
- New merchant admin service tests: 6 passed.
- Route auth/CORS tests include all 3 new endpoints.
- Backend syntax check: pass.
- Backend static check: pass.
- `website/admin-api.js` syntax check: pass.

## Not done
- No Firebase/Cloudflare deployment or live API test.
- Merchant lists still read from Firestore in read-only mode.
- Legacy password-reset approvals, rider administration, wallet/payment, notifications, banner and pricing/config writes are not migrated by this patch.
- No automatic rollback of an already-created Firebase Auth user if merchant-request approval API fails.
