# CHOLVO Centralized Backend — Phase 10

Phase 10 extends the Phase 9 Unified Order API with rider identity/KYC workflow, rider presence and location, delivery dispatch/assignment, delivery lifecycle actions, and privacy-scoped customer tracking.

## Included

- All Phase 5–9 source, tests and documentation retained as the baseline.
- Rider self-registration and admin KYC review.
- Online/offline presence and validated, throttled GPS updates.
- Merchant/admin delivery dispatch to an eligible rider; one active assignment per rider.
- 90-second assignment offer expiry, accept/reject, pickup and delivery completion.
- Customer-owned tracking with fresh coordinates only and no rider identity exposure.
- Audit events and regression tests.
- Private Firebase Storage rules for KYC and delivery proof, including rider/customer/admin access boundaries.
- Server-side Storage metadata verification for object existence, uploader ownership, content type and size.
- Firestore client rules explicitly deny direct client access to rider presence, delivery records and active-assignment locks.
- Expired offer locks can be atomically reclaimed during a later dispatch.

## Validate locally

```bash
npm install
npm test
npm run check
```

Current local source validation: **74/74 automated tests pass** and JavaScript syntax checks pass. Firebase Emulator and Storage Rules tests are authored but have not yet been executed; Staging, load and mobile integration tests remain outstanding.

See `docs/phase10-implementation.md`, `docs/api-contract-phase10.md`, and `INSTALLATION.md`.

## Deployment status

Not deployed. Phase 9 baseline ZIP is not modified. No Production Firebase or Cloudflare resources were changed. Do not deploy until Firestore/Storage rules are reconciled, Emulator and Staging tests pass, API indexes and TTL are reviewed, and the rollout checklist is approved.
