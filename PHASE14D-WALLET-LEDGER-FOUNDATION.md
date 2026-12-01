# Phase 14D — Rider Wallet Ledger Foundation

## Implemented in this phase
- Standardized signed wallet convention: positive = company owes rider; negative = rider owes company; zero = settled.
- Added integer minor-unit validation and a pure ledger balance projection.
- Added immutable ledger-entry construction with rider, actor, reference, currency, status and idempotency metadata.
- Added focused Node tests for sign, status filtering, validation, traceability and overflow.

## Important boundary (not silently guessed)
The existing Rider App calculates `balance = COD - approved riderPayments` and allows the client to create `riderPayments` directly in Firestore. That model does not implement the user's two-sided wallet semantics and must not remain the source of truth after cutover.

The order settlement equation is not yet encoded. The confirmed example includes restaurant cash paid by rider, customer cash collected, and rider delivery earning, but the business policy for platform commission, cash already held by rider, merchant online payments, refunds and adjustments must be represented explicitly. This phase therefore accepts a server-calculated signed `amountMinor`; it does not infer a financial delta from incomplete order fields.

## Required next implementation steps
1. Add authenticated backend wallet summary/history endpoints backed by Firestore ledger records.
2. Add server-only idempotent order settlement posting, with all reads before writes in a Firestore transaction.
3. Add withdrawal request and finance approval/payment confirmation workflow.
4. Remove Rider App direct writes to `riderPayments` only after backend endpoints and migration compatibility are verified.
5. Update Firestore rules to deny rider-side wallet/ledger mutation after cutover.
6. Add reconciliation tests and staging acceptance before production rollout.

## Safety
No production Firestore rules were changed. No live balances or existing payment records were migrated or modified. This commit is isolated to the existing audit branch.
