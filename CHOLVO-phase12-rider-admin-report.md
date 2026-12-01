# CHOLVO Phase 12 — Rider Admin Backend Integration: Report

Source of truth: `CHOLVO-phase11-merchant-admin-integration.zip` (worked on a separate copy; the upload itself was not modified).
**Nothing was deployed. No Firebase, Cloudflare, Production or Staging resource was contacted. No live data was read or written.** The sandbox has no network; all tests use in-memory fakes.

> ## Read this first — deployment prerequisites
> 1. **`window.CHOLVO_API_BASE` is not set anywhere in the website source** (Phase 11 deliberately left it to the environment config). Until it is set, every Rider button that now uses the API (approve, reject, block, unblock, activate, deactivate, set pending, archive, restore) **fails closed with "Admin API is not configured"**. Before Phase 12 these Rider actions worked through Firestore alone, so this is a real change in operating requirements, the same one Merchant/Order admin actions already have.
> 2. The signed-in admin needs an active `adminMemberships/{uid}` record and an `admin`/`super_admin` role claim (Phase 5 identity); the legacy e-mail-only admin has no access to these endpoints.
> 3. The backend with the new route `PATCH /api/admin/riders/{riderUid}/status` must be deployed and the admin origin allowed in `ALLOWED_ORIGINS`.
> 4. **`website/functions/api/create-rider.js` is still the OLD version** (see §9, finding F1).

## 1. Audit summary (full text: `PHASE12-AUDIT.md`, written before any edit)
- Baseline measured first: backend `npm test` 230 tests / 229 pass / 0 fail / 1 skip; `check`, `static-check`, `node --check admin-api.js`, and the inline `admin.html` script all OK.
- `reviewRiderKyc()` (the existing `POST /api/admin/riders/{riderUid}/verification`) was inspected and **reused, not duplicated**. Its rider-KYC code was byte-identical to my Phase 11 version.
- Meaning of the fields: `approvalStatus`/canonical `status` = KYC + sanction; `active` = reversible operational pause that never grants eligibility; eligibility = login-linked ∧ status active ∧ `active !== false` ∧ online.
- The legacy dashboard did: client-side approve transaction (`riderCounter`), `approvalStatus` writes for any→any transitions (BLOCKED→APPROVED without any KYC check), `active` toggles, and **hard deletes** of rider docs.

## 2. Files changed (vs the uploaded baseline; 11 files, +1044 / −33)
| File | Change |
|---|---|
| `backend/functions/_shared/admin/riders.js` | **new** — `setRiderAdminState()` |
| `backend/functions/api/admin/riders/[riderUid]/status.js` | **new** — route `PATCH` (+`OPTIONS`) |
| `backend/functions/_shared/logistics/service.js` | `reviewRiderKyc`: meaningful-reason check; audit now carries `reason` and `riderCode` (approve/reject logic untouched) |
| `backend/functions/_shared/compat/legacy-schema.js` | `normalizeRider`: an admin's deliberate Deactivate is not reported as "drift" (effective status unchanged: still not eligible) |
| `website/admin-api.js` | new Rider methods; **error-message extraction fixed** (see §7); Merchant/Order methods untouched |
| `website/admin.html` | Rider section only (markup line 150 + lines 493–601) |
| `backend/tests/phase12-rider-admin.test.js` | **new**, 32 tests |
| `backend/tests/phase12-admin-api-adapter.test.js` | **new**, 10 tests |
| `backend/tests/phase12-admin-ui.test.js` | **new**, 19 tests |
| `backend/tests/phase11-routes.test.js` | the two rider admin routes added to the route auth/CORS list |
| `PHASE12-AUDIT.md`, this report | documents |
A line-by-line diff of `admin.html` shows changes **only** at the markup insertion and inside the Rider block; Merchant/Order/Dispatch/Cash code is byte-identical.

## 3. APIs
### Reused (unchanged contract): `POST /api/admin/riders/{riderUid}/verification` `{decision:"approve"|"reject", reason?}`
Admin only. Approve requires evidence (canonical: `verification.status==="submitted"`; legacy: `PENDING` + `photo` + `riders/{uid}/docs/nidFront`), else `409 KYC_NOT_SUBMITTED`; allocates `riderCode` from `config/riderCounter` (default 10001, keeps an existing code); writes the legacy mirror; audit event.
Two hardening changes only: reject now needs a **meaningful reason** (≥5 characters including ≥3 letters/digits in any script; previously 3 characters of anything), and the audit event records the reason / assigned code.

### New: `PATCH /api/admin/riders/{riderUid}/status` — body `{ "action": … }`, nothing else allowed
| action | Behaviour (all idempotent: repeating returns `changed:false`, writes nothing, no audit) |
|---|---|
| `block` | login-linked riders only. legacy: `approvalStatus=BLOCKED`; canonical: `status=suspended` + mirror. Forces `isOnline/online=false` and the presence record offline. Records `blockedAt/By/From`. Does **not** touch `active`, name, phone, KYC data. Reports a live delivery (`activeDelivery`) but never cancels it. |
| `unblock` | Returns to **ACTIVE only if KYC approval is demonstrable** (canonical `verification.status` approved/legacy_approved; legacy: `privacyAccepted` ∧ `photo` ∧ `approvedAt` ∧ `docs/nidFront`). Otherwise back to review (`pending`/`verification_submitted`, or `rejected` if it was rejected). Response `requiresKycReview`. Never online. |
| `deactivate` / `activate` | Toggles the `active` pause (+ offline on deactivate). `activate` refuses blocked (`RIDER_BLOCKED`) and not-approved (`RIDER_NOT_APPROVED`) riders: activation is not approval. |
| `reopen_review` | ("Set pending") login riders that are active/rejected → pending review, offline. Canonical riders are marked `submitted` only when evidence exists, so the review endpoint can approve them later. Refused while blocked. |
| `archive` | Soft delete: rider blocked + inactive + `archived`, offline. **Refused (`RIDER_HAS_ACTIVE_DELIVERY`)** while an active delivery assignment or a live legacy order exists. Nothing is deleted. |
| `restore` | Clears `archived`; the rider stays blocked/inactive until explicit unblock and activate. |
Errors: `ADMIN_ONLY` 403, `UNAUTHENTICATED` 401, `RIDER_NOT_FOUND` 404, `INVALID_RIDER_ACTION`/`FIELD_NOT_ALLOWED`/invalid id 400, `RIDER_NO_LOGIN`, `RIDER_BLOCKED`, `RIDER_ARCHIVED`, `RIDER_NOT_APPROVED`, `RIDER_HAS_ACTIVE_DELIVERY` 409. Both schemas supported. Every change is one atomic transaction (rider, presence, audit). Writes use nested-path `patch`, so unrelated fields and Timestamp types are untouched.

## 4. Workflows (A–F)
| | Requirement | Result |
|---|---|---|
| A | Approve via existing KYC API, riderCode preserved, no approval without evidence | **Migrated.** `approveRider(id)` now calls the API. riderCode behaviour verified by tests before replacing the client transaction (10001 start, sequential, configured counter, existing code kept, 3 concurrent approvals → 3 distinct codes). |
| B | Reject with a real reason, reason UI, audit | **Migrated.** Inline reason panel (textarea, validated in UI, adapter and server); reason stored on the rider and in the audit event. |
| C | Block/Unblock, both schemas, admin only, forced offline, no KYC bypass, audit | **Migrated** (new API). |
| D | Activate/Deactivate without confusing KYC | **Migrated** (new API; see table above). |
| E | Deletion | **Hard delete removed; replaced by Archive** (reasoning in §6). |
| F | Details & KYC documents | Preserved; Firestore **read-only**; added an evidence-complete/incomplete notice and a private-storage KYC summary. Images only from in-page `data:` URLs (never public links); storage paths are not rendered. |

## 5. Dashboard behaviour (UI differences you will see)
Kept: card layout, colours, `#riderCode` display, Review details with image zoom, Active/Inactive badge, Add-rider form (with and without login), no-login riders.
Changed on purpose: buttons now follow the server rules — **Approve/Reject only for pending riders; "Set pending" for active/rejected riders; Unblock instead of "Approve" for blocked riders** (the old panel allowed BLOCKED→APPROVED with no KYC check); to reject an already-approved rider use Set pending first, then Reject. **"Delete" → "Archive"** with a confirmation that says nothing is deleted and that the Firebase Auth login must be removed separately. New "Show archived riders (N)" toggle and Restore. Loading state ("Working…"), all buttons of the card disabled while a request runs, second click refused, list refreshed only after success, server message shown on failure.

## 6. Why Archive instead of Delete (E)
References to a rider exist in `deliveries.riderUid`, `riderActiveAssignments`, `riderPresence`, `riderPayments.riderId`, denormalised order rider fields and audit logs. A hard delete also cannot remove the Firebase Authentication account (this backend has no Admin credentials), and a deleted profile with a live login leaves the rider locked out and the phone number unusable. So the existing record is kept; Archive makes the rider ineligible and hidden, and the UI/response tell the admin to remove the login in Firebase Authentication if needed.

## 7. Adapter (`website/admin-api.js`)
Added `reviewRiderKyc`, `setRiderState`, `blockRider`, `unblockRider`, `activateRider`, `deactivateRider`, `reopenRiderReview`, `archiveRider`, `restoreRider`: Firebase ID token in `Authorization`, correct method/endpoint, id/action/decision/reason validated **before** any request, friendly messages for every new error code, no Firestore code in the file (tested), no retry, no fallback.
**Pre-existing bug fixed:** `request()` read the error code from `body.code`, but the backend sends `{ok:false,error:{code,message}}`, so friendly messages never appeared and every failure showed "Admin API request failed (409)". It now reads `error.code`/`error.message` (and still accepts the old shape). Merchant/Order *method source* is byte-identical (SHA-256 per method, asserted in tests); those flows only benefit from better error text.

## 8. Remaining direct Firestore operations in the Rider area
| Where (admin.html line) | Operation | Classification |
|---|---|---|
| 489 | read `riders` list | Intentionally read-only |
| 557 | read `riders/{id}/docs` (private base64 KYC, admin session only) | Intentionally read-only |
| 328, 272, 235 | read riders for the order-assignment list / dashboard / backup | Intentionally read-only |
| 586 | `riders.add` — rider **without app login** | **Still requiring migration** (no endpoint exists; outside A–F). Retained so Rider creation is not removed; commented in code. Under the prepared post-cutover rules this write would be refused. |
| 358 | `orders/{tn}.update` clearing `riderId/riderName/…` (Orders tab "unassign") | Still requiring migration — Orders/dispatch area, not Rider management |
| 606, 608 | `config/riderSystem` (fee, notification text) | Out of scope by instruction; retained |
| 612–633 | `riderPayments` read/approve/record cash | Out of scope by instruction; retained |
**Removed in this phase** (confirmed by diffing against the baseline): client transaction on `riders` + `config/riderCounter`, `approvalStatus` update (reject / block / set pending), `active` update, and the hard deletes of `riders/{id}` and `riders/{id}/docs/*`.
Note: Firestore rules are unchanged and not deployed, so the old direct-write paths remain *permitted by rules* for any other client until the post-cutover rules are applied.

## 9. Findings and known limitations
- **F1 — KYC bypass still exists in `create-rider.js`.** The website's `functions/api/create-rider.js` still creates riders directly as `APPROVED` with no KYC and no `riderCode`. My Phase 11 PENDING version exists in `backend/patches/website/` but was never applied to the website source. I did **not** change it: doing so alters working behaviour (new riders could not work until KYC is submitted, and the Rider App has no KYC upload for them yet) and needs your decision (R9).
- Riders that were approved without KYC (that route, or by hand): if blocked and then unblocked they return to **review**, not active, and — having no evidence — cannot be approved. This is the intended "no KYC bypass"; the remedy is KYC through the Rider App (R9).
- **Blocking does not stop a delivery already accepted** (pre-existing Phase 10/11 gap: the rider delivery actions do not re-check rider status). Block reports the live delivery and warns the admin; Archive refuses while one exists.
- Archive's check of live *legacy* orders (assigned by the old panel without a `deliveries` record) runs just before the transaction, so a delivery assigned in that instant could slip through.
- The Firebase Auth account is never touched by any action.
- Admin-created riders without login: only Deactivate/Activate/Archive/Restore (block/unblock/review are meaningless without a login and answer `RIDER_NO_LOGIN`).
- The order-assignment dropdown still lists any rider with `active !== false` (including pending ones); the dispatch API refuses ineligible riders (unchanged behaviour).
- Reject reason minimum raised from 3 to 5 meaningful characters (API contract change).

## 10. Security checks (each is covered by a test unless noted)
Admin-only on all 7 actions and the review (operations, rider, merchant, customer, role-less → 403; missing user → 401; no writes on refusal) · 401 without Bearer and CORS refusal for both rider admin routes · strict body (`FIELD_NOT_ALLOWED`), id pattern, no `delete` action · no Firestore fallback and no Firestore code in the adapter · duplicate clicks → one request · concurrency (3 simultaneous blocks → 1 write, 1 audit; 3 simultaneous approvals of one rider → 1 success; 3 different riders → 3 distinct codes) · KYC evidence enforced for approve and for unblock-to-active · KYC data never deleted by any action · no public URLs for KYC images, rejection reasons and names HTML-escaped (XSS test) · atomic commit (failed commit leaves nothing) · audit event on every change, none on no-ops.
Mutation checks (broke the code on purpose, confirmed tests fail, restored): removing the KYC evidence condition on unblock (3 tests failed), removing the admin check (1 failed), removing the duplicate-click guard (2 failed), adding a Firestore fallback after an API failure (3 failed).

## 11. Test results (actual runs)
| Command | Result |
|---|---|
| `npm --prefix backend test` | **295 tests — 294 PASS, 0 FAIL, 1 SKIP** (baseline was 230 / 229 / 0 / 1) |
| `npm --prefix backend run check` | PASS (exit 0) |
| `npm --prefix backend run static-check` | PASS (exit 0) |
| `node --check website/admin-api.js` | PASS (exit 0) |
| inline script of `website/admin.html` (`node --check`) | PASS (exit 0) |
New tests: **65, all PASS, 0 FAIL, 0 SKIP** — `phase12-rider-admin` 32 · `phase12-admin-api-adapter` 10 · `phase12-admin-ui` 19 · `phase11-routes` +4 (route auth/CORS for the two rider routes). Existing tests unchanged: 230 → still 229 pass + 1 skip. Merchant Admin: `phase11-admin-merchants` 6/6 PASS, plus 4 adapter tests proving the Merchant methods are byte-identical and behave as before.
The 1 SKIP is the real-`jose` JWT block (`jose` is not installed here): **NOT RUN**.

**NOT RUN (do not read as passed):** browser end-to-end of the dashboard (the UI tests execute the real Rider code against a stub DOM, not a browser: layout, CSS, real clicks and `confirm()` dialogs are untested) · real `jose` JWT verification · Firebase Emulator and Firestore rules · real Firestore transaction behaviour (modelled by an in-memory fake) · any live API call · deployment.

## 12. Confirmation
No deployment, no Firebase/Cloudflare command, no network call, no change to any live database or credential, no new repository or project. The uploaded ZIP was extracted to a separate working copy; the Merchant Admin integration was left intact (tests above).
