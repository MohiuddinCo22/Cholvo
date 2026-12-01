# Phase 14C — Wallet and Customer Profile Migration Gate

Date: 2026-11-30
Branch: `audit/launch-readiness-2026-11-30`

## Decision

Do not switch either screen to the existing API yet. The current server contracts do not contain enough behavior to preserve the existing application data and financial meaning safely.

This is an implementation gate, not a claim that these features are complete.

## Rider wallet — verified source behavior

Current Rider App `rider-app/src/wallet.jsx`:
- Reads delivered orders from `orders` filtered by `riderId` and `status == Delivered`.
- Reads `riderPayments` for the rider.
- Calculates COD, delivery earnings, approved payments, pending payments and payable amount in the client.
- Creates a pending payment document directly from the client with amount, method and optional reference.

Current post-cutover rules candidate still permits rider-created pending `riderPayments` documents. This is a transitional client-write path, not a server-authoritative ledger.

The finance design in `backend/docs/previous-phases/finance-ledger-and-cod.md` requires append-only balanced ledger postings, integer minor units, idempotency keys, actor identity, server-computed amounts and reconciliation. No wallet/ledger API route was found in the reviewed API route inventory.

### Required before implementation

1. Confirm whether rider payment submission means cash handed to the office, a bKash/Nagad transfer, or either; define the evidence and review workflow for each.
2. Define how COD physically held by a rider is reconciled against delivery fees and merchant/platform amounts. The current `cod - approved payments` formula is not a complete accounting ledger.
3. Define the authoritative per-delivery earning source and treatment of cancelled, returned, adjusted and disputed orders.
4. Implement server-side ledger posting with integer BDT minor units, idempotency, transaction concurrency protection, append-only corrections, admin approval audit trail and reconciliation.
5. Add tests for duplicate requests, concurrent submissions, overpayment, invalid methods, cross-rider access, approval/rejection and ledger balance invariants.
6. Only then remove rider client write permission and switch the wallet UI to the API.

No financial policy or balance calculation was guessed or changed in this phase.

## Customer profile and addresses — verified source behavior

Current Customer App `customer-app/src/store.jsx`:
- Loads profile from `customers/{uid}`.
- Reads and updates saved addresses directly on that document.
- The profile screen displays name and phone from that legacy document.

Current API `backend/functions/api/profile.js` calls `getUserProfile` and `updateUserProfile`. The service stores `users/{uid}` and exposes only display name, photo URL and preferred language. It does not currently expose phone or address CRUD.

Therefore a direct client switch to this API would risk losing profile fields and saved addresses from the app experience.

### Required before implementation

1. Define canonical customer profile fields, including phone verification ownership and address schema.
2. Add owner-scoped address list/create/update/delete API operations with validation and audit policy.
3. Provide a compatibility migration/dual-read plan from `customers/{uid}` to `users/{uid}`; preserve all existing addresses and IDs.
4. Add migration idempotency and tests for existing, missing, partial and conflicting profiles.
5. Switch the app only after the API and compatibility tests pass; then tighten Firestore client write rules.

No customer profile data was migrated or deleted in this phase.

## Validation boundary

- GitHub Actions quality workflow succeeded for commit `c02f924e253c13d827d6f976e8fc500f28af309e`.
- That workflow covers dependency installation, configured unit tests, backend source checks and app builds.
- It does not execute Firestore Emulator security tests, financial integration tests, live Staging/Production E2E, or real-device Android/iOS tests.
- No Staging or Production data/configuration was accessed or changed.

## Next safe implementation order

1. Agree and document the rider COD/settlement rules and payment evidence policy.
2. Implement and test the server-side wallet ledger.
3. Implement customer profile and address API contracts with legacy compatibility.
4. Migrate both app screens.
5. Remove obsolete direct client write permissions only after Emulator tests prove the new flows.
