# Phase 14E — Rider Wallet Read API

Date: 2026-11-30
Branch: `audit/launch-readiness-2026-11-30`

## Implemented

- `GET /api/riders/me/wallet` returns the authenticated user's own server-maintained wallet projection.
- `GET /api/riders/me/wallet/transactions?limit=50` returns the rider's own recent immutable ledger entries, bounded to 1–100 rows.
- Both endpoints use the existing Firebase identity middleware and require a canonical `riders/{uid}` profile. They do not rely on a Firebase custom role claim because rider registration does not provision such a claim.
- Reads are scoped to `riderWallets/{uid}` and `riderWallets/{uid}/entries`; no client-supplied rider UID is accepted.
- Currency values are integer minor units. For BDT, 100 poisha = ৳1.
- Balance direction is explicit: positive = company owes rider; negative = rider owes company; zero = settled.
- Withdrawable balance is a server-maintained projection and cannot exceed a positive wallet balance.

## Deliberate safety boundary

This phase is read-only. It does not:
- create ledger entries or alter wallet balances;
- infer settlement from legacy COD/order fields;
- accept rider-supplied settlement amounts;
- create withdrawals or approve payouts;
- remove the existing legacy `riderPayments` write path;
- change Firestore rules or production configuration.

The order settlement equation and withdrawal evidence/review policy remain business decisions. Until those are defined and tested, adding money movement endpoints would be unsafe.

## Data contract

Wallet projection document:
`riderWallets/{riderUid}`

Required projection fields:
- `balanceMinor`: signed safe integer in poisha.
- `withdrawableMinor`: non-negative safe integer; must not exceed positive `balanceMinor`.
- `currencyCode`: defaults to `BDT`.
- `ledgerVersion`: non-negative integer.
- `updatedAt`: server timestamp/string.

Ledger history subcollection:
`riderWallets/{riderUid}/entries/{entryId}`

Entries are read-only to the rider. The existing Phase 14D ledger entry builder remains the canonical construction primitive.

## Tests added

- zero, positive and negative balance direction;
- server projection validation and withdrawable ceiling;
- missing rider profile rejection;
- rider-scoped transaction history and result limit;
- malformed balance rejection.

## Not yet verified

GitHub Actions must complete for this commit. No local Windows run, Firebase Emulator test, Staging integration test, payout-provider integration or Production deployment is claimed.
