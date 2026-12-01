# CHOLVO Staging Acceptance Checklist

## Before deploying any candidate
- [ ] Confirm staging project is `cholvo-staging`; verify production is `chovo-35252` and never target it by default.
- [ ] Export staging Firestore data and save current staging rules.
- [ ] Confirm Cloudflare Pages staging environment and exact `FIREBASE_PROJECT_ID`.
- [ ] Configure exact `ALLOWED_ORIGINS`; do not use wildcard origins.
- [ ] Install dependencies and run static checks.
- [ ] Run Firestore Rules Emulator tests from Phase 2 and retain full output.
- [ ] Review all rule diffs against legacy rules.

## Identity and authorization
- [ ] No email-only admin access.
- [ ] Invalid, expired, wrong-project and missing tokens are rejected.
- [ ] Customer, merchant, rider, support, operations, finance, admin and super_admin are tested.
- [ ] Tenant and branch boundary tests prove cross-merchant access is denied.
- [ ] Disabled users and revoked sessions are rejected by the final trusted auth layer.
- [ ] Sensitive actions create audit events.

## Commerce and delivery
- [ ] Each order type creates a normalized order and typed details.
- [ ] Server recomputes all totals and delivery charges.
- [ ] Duplicate submit with same idempotency key creates one order.
- [ ] Merchant accept/reject/ready transitions are legal and scoped.
- [ ] Rider cannot update unassigned delivery or skip stages.
- [ ] Customer tracking contains no private contact/address data.
- [ ] Old `orders` and `foodOrders` readers continue to work during compatibility period.

## Finance
- [ ] Client writes to balances and ledger are denied.
- [ ] Ledger postings balance per currency.
- [ ] COD paid-to-vendor and prepaid-to-vendor cases reconcile.
- [ ] Duplicate payment webhooks do not duplicate postings.
- [ ] Refund and settlement approvals enforce separation of duties.

## Release
- [ ] Smoke-test website, Merchant App and Rider App on staging.
- [ ] Customer App source/integration is supplied and tested before customer rollout.
- [ ] Monitor logs, failed requests, order counts and reconciliation.
- [ ] Rollback rules/functions and owner are documented.
- [ ] Production release requires separate explicit go/no-go and fresh backup.
