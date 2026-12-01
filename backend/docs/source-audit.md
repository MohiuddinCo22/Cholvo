# CHOLVO Source Audit — Phase 9 Handoff

## Baseline reviewed

- Phase 7 package: `CHOLVO-backend-phase7.zip`
- Phase 8 package: `CHOLVO-backend-phase8.zip`
- Phase 8 ZIP integrity was verified before extending the source.
- Phase 8 Catalog API, validation, Firestore transaction/repository/idempotency utilities, auth handler, and test harness were inspected.

## Phase 9 additions

- Unified customer order API and merchant suborder API.
- Server-side price snapshots from product/variant documents.
- Multi-vendor order grouping by merchant and branch.
- Optional inventory reservation where the matching inventory document exists.
- Merchant accept/reject decisions with exact `orders.read` and `orders.manage` permissions.
- Customer cancellation while parent order is pending merchant confirmation.
- Event history and audit persistence.

## Local validation

- `npm test`: 60/60 passed.
- `npm run check`: passed.
- ZIP integrity: to be verified in the release package.

## Boundaries

- Firebase Emulator tests not run.
- Staging integration not run.
- Production deployment not performed.
- Delivery charge remains pending a trusted road-route quote.
- Online payment remains `unpaid` until a payment provider integration is added.


## Phase 10 hardening update

- Phase 9 application source (`functions/`, baseline `firestore/` rules and Phase 9 tests) was compared byte-for-byte with the Phase 10 workspace: all 42 baseline function files, both baseline Firestore rules files and all 5 baseline test files are unchanged.
- Added a separate candidate `firestore.rules.phase10` with server-only client-rule guards for `riderPresence`, `deliveries` and `riderActiveAssignments`; Phase 9 rules remain unchanged.
- Added private Firebase Storage rules for rider KYC and delivery proof, plus server-side object metadata verification.
- Added atomic stale-offer lock reclamation and stricter delivery-completion payload validation.
- Current local validation: `npm test` 74/74 passed; `npm run check` passed.
- Firestore/Storage Emulator tests are authored but not executed because Firebase CLI and the rules-test dependencies are not installed in this workspace.
- No staging or production services were accessed or changed.
