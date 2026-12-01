# Finance, Wallet, COD and Settlement Controls — v1

## Non-negotiable design
- Client apps never write wallet balances or ledger entries.
- Ledger entries are append-only; corrections use compensating entries, never edits/deletes.
- Every entry has `accountId`, `currencyCode`, integer `amountMinor`, `direction`, `referenceType`, `referenceId`, `idempotencyKey`, `actorUid`, `createdAt`.
- Debit/credit postings must balance within each currency and transaction.
- A cached account balance is a projection; the ledger is the source of truth.

## Suggested account types
`customer_payable`, `merchant_payable`, `rider_payable`, `platform_revenue`, `cash_in_transit`, `payment_clearing`, `refund_payable`, `tax_payable`.

## CHOLVO COD flow
1. Quote and order snapshot item amount, delivery charge, any platform fee/discount and currency.
2. On pickup, record whether rider paid merchant cash, or merchant had already received online payment.
3. On customer collection, record collected amount and payment method.
4. Record rider delivery earning separately from cash physically held.
5. Reconcile rider cash-in-hand, merchant payable and platform revenue.
6. Create settlement batch; finance user prepares and a different authorized finance user approves when policy requires.
7. Mark paid only after provider/bank/cash confirmation is recorded.

## Required controls
- Provider webhook signature verification and event deduplication.
- No client-supplied final totals; recompute from catalog/quote snapshot on server.
- Refunds reference original payment and cannot exceed refundable amount.
- Settlement approval requires scoped finance permission and immutable audit trail.
- Daily reconciliation report: orders vs payments vs COD collected vs rider cash vs merchant payouts vs platform fees.
- Never store raw card data, banking passwords, provider secrets or service-account credentials in Firestore.
