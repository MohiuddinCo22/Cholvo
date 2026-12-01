# CHOLVO Backend Phase 10 — Installation

## Prerequisites

- Node.js 20 or later
- npm
- Existing CHOLVO Phase 9 backend project
- Firebase Emulator project for integration testing
- Cloudflare Pages Functions staging project for integration testing

## Local validation

```bash
npm install
npm test
npm run check
```

## Merge

Merge the Phase 10 `functions/` and `docs/` additions into the existing Cloudflare Pages Functions project. Preserve project-level configuration and review the full diff. Do not replace production configuration blindly.

New routes are listed in `docs/api-contract-phase10.md`. Shared logic is under `functions/_shared/logistics/`.

## Firebase rules and configuration

- Use `firestore/firestore.rules.phase10` as the candidate Firestore rules file; it preserves the legacy Phase 2 rules and denies direct client access to Phase 10 logistics collections.
- Use `storage.rules` for private KYC and delivery proof objects. Upload custom metadata `ownerUid` on all objects; delivery proof must also include `deliveryId`.
- Set the exact Firebase Storage bucket in `FIREBASE_STORAGE_BUCKET` as a Cloudflare secret/variable. Never put credentials in client-side `VITE_*` variables.
- `firestore/firestore.indexes.phase10.json` declares the `riderPresence.expiresAt` TTL policy. Validate it in a non-production Firebase project before applying.
- From `rules-tests/`, install dependencies and run `npm run test:emulator` to execute Firestore and Storage Rules tests.

## Required pre-deployment work

1. Reconcile the new `riders/{uid}` schema with legacy Rider App data and active Firestore rules.
2. Keep `riderPresence`, `deliveries`, and `riderActiveAssignments` inaccessible to direct client reads/writes; use authenticated server APIs.
3. Execute the authored Firebase Storage Rules tests and validate object ownership/existence checks against a non-production bucket.
4. Configure and test Firestore indexes required by filtered delivery queries.
5. Apply the `riderPresence.expiresAt` TTL policy only after validating it in a non-production project.
6. Run Firestore/Storage Emulator tests, Cloudflare staging tests, API contract tests, load tests and mobile-app integration tests.
7. Add per-UID/IP edge rate limiting and review privacy notices, location retention, rider consent and customer tracking polling interval.

## Server-side environment

Existing Phase 5–9 environment variables remain required:
- `FIREBASE_PROJECT_ID`
- `FIREBASE_SERVICE_ACCOUNT_JSON` (Cloudflare Secret)
- `FIREBASE_STORAGE_BUCKET` (exact Firebase Storage bucket name)
- `ALLOWED_ORIGINS` (exact comma-separated origins)

Never expose service-account credentials in client apps or `VITE_*` variables.

## Rollout boundary

This ZIP is a source package only. It includes candidate Firebase Storage rules, Firestore client rules and a TTL/index configuration, but none have been applied to a Firebase project. Notification delivery, automatic nearest-rider routing and app releases are not included. No Production Firebase or Cloudflare resources were changed while creating it.
