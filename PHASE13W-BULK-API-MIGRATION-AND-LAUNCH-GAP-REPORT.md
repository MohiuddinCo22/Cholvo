# CHOLVO Phase 13W — Bulk API Migration & Launch Gap Report

Date: 2026-11-28

## Completed in this phase

### Rider FCM token writes moved behind authenticated Backend API
- Added `PUT /api/riders/me/push-token`.
- The API accepts only `{ token }`; token must be a non-empty bounded string or `null` to remove it.
- Backend verifies the authenticated rider profile exists and is in an eligible lifecycle state (`active` or `pending_verification`). Suspended/rejected/ineligible riders cannot register a token.
- Token value is never copied into audit metadata. Register/remove operations create audit events.
- Rider App registration, diagnostics refresh, and logout now call the authenticated API rather than writing `riders/{uid}.fcmToken` directly from the client.
- Added service tests for valid register/remove, malformed payloads, and ineligible accounts.

## Verification
- Backend test suite: 348 total, 346 passed, 0 failed, 2 skipped.
- `npm run check --prefix backend`: PASS.
- `npm run static-check --prefix backend`: PASS.
- Rider/Customer/Merchant Vite builds: NOT RUNNABLE in this environment because dependencies are absent (`vite: not found`).
- Firebase Emulator: NOT RUN in this phase; emulator dependencies/runtime are not available in the current workspace.
- No live Firebase, FCM delivery, Cloudflare staging, Android/iOS device, or production tests were performed.

## Remaining direct-write / migration work — deliberately not forced

The following paths still need dedicated schema and lifecycle work before safe migration:

1. Rider registration and KYC: current Rider App registration stores a legacy profile shape and base64 document blobs under `riders/{uid}` and `riders/{uid}/docs/*`. The canonical Backend registration accepts a much narrower schema and KYC requires private Cloud Storage object paths. A safe migration requires a client upload flow to private Storage, server verification of object ownership/metadata, and a compatibility plan for existing pending/rejected riders. Simply replacing the writes would break onboarding or leak identity documents.
2. Rider wallet/payment: current wallet reads legacy `orders` and `riderPayments`; there is no complete canonical finance ledger/payment API for the existing COD reconciliation workflow. A new payment endpoint must calculate payable balance server-side and enforce duplicate/idempotent payment requests before replacing the client write.
3. Merchant order cancellation: current Merchant App acts on legacy tracking-number `orders/{TN}` and `tracking/{TN}` documents. Existing `/api/orders/{orderId}/cancel` is for canonical customer orders and is not a valid substitute. A dedicated legacy merchant cancellation transaction must check merchant ownership, delivery lifecycle, dispatch locks and update the canonical delivery projection consistently.
4. Merchant menu/store management: current UI uses legacy `stores` and `menuItems`; Backend catalog APIs use canonical `merchants`, `branches`, `products`, `categories`, `menus`, `inventory`. Migration needs a deliberate data mapping/import and UI conversion, not just swapping endpoints.
5. Customer profile/addresses: current app stores `customers/{uid}`; current profile API uses canonical `users/{uid}`. These are not interchangeable without migration/dual-read and a cutover plan.
6. Merchant registration/password-reset legacy flows still use `merchantRequests` / `passwordResets` client writes and require dedicated anti-abuse and identity-verification API design.

## Launch blockers
- Install dependencies from lockfiles in a network-enabled controlled environment and produce Customer, Merchant and Rider builds.
- Confirm native Android and iOS project generation/configuration for all three apps, then build and test on real devices. Capacitor config files alone do not prove the native projects are build-ready.
- Run Firebase Emulator security tests, including denial of direct client writes to protected collections.
- Configure and test Cloudflare Scheduler, Firebase service-account permissions, FCM credentials and private Storage rules in staging.
- Complete end-to-end dispatch tests: order accepted → dispatch job → rider offer → accept/reject/timeout → retry/admin queue → pickup → delivery completion.
- Perform concurrency/load/recovery testing and obtain explicit production deployment approval.

## Deployment status
No staging or production deployment was performed. Auto Dispatch remains disabled by default. This phase is a source-code/API migration increment, not a launch approval.
