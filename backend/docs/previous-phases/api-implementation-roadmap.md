# API Implementation Roadmap

## Implemented in this pack
- Firebase ID-token cryptographic verification for Cloudflare Pages Functions.
- Safe `/api/me` endpoint.
- CORS allowlist helper and coarse role helper.

## Must be implemented before privileged business APIs
1. Revocation/account-disabled check via trusted Firebase Admin environment or a narrowly scoped trusted identity service.
2. Trusted role and scope resolver (custom claims + Firestore grants); no request-body role/scope.
3. Firestore server-side repository adapter and transaction wrapper.
4. Request schema validation and request-size limits.
5. Idempotency storage and replay response behavior.
6. Structured audit logger with sensitive-field redaction.
7. Rate limiting for OTP, login-adjacent and public endpoints.
8. Payment provider signature verification and webhook deduplication.

## API delivery order
A. Identity and RBAC: `/api/me`, role assignment, staff membership, audit.
B. Merchant and branch: onboarding, approval, staff, opening hours.
C. Catalog: categories, products, variants, inventory.
D. Quote and order: quote, create, read, cancel, event transition.
E. Delivery: rider presence, dispatch offer, accept/reject, stage update.
F. Finance: payment intent, verified webhook, ledger posting, settlement, refund.
G. CMS/global: country/city/zone, app config, banners, translations.

Each endpoint must have request/response schema, role/scope matrix, tests, idempotency policy, audit behavior, and rollback plan before release.
