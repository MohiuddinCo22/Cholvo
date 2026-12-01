# CHOLVO Safe Migration Plan

## Phase 0 — Freeze and backup
- Export production Firestore data and current rules/indexes.
- Record current deployed Cloudflare Pages Functions and environment variables (names only; never copy secret values into docs).
- Tag/backup current GitHub commits.
- Keep staging and production isolated.

## Phase 1 — Foundation (current)
- Complete source audit.
- Define target data model, roles, API contract and compatibility mapping.
- Add a non-sensitive health endpoint.
- No production data or rules changes.

## Phase 2 — Security foundation in staging
- Implement Firebase ID token verification in Cloudflare API.
- Add explicit custom-claim roles and scoped authorization.
- Add automated rules tests for customer, merchant, rider, admin and unauthenticated users.
- Replace inferred admin checks in privileged endpoints with explicit role verification.
- Test all existing app flows.

## Phase 3 — Versioned schema and compatibility
- Add `schemaVersion` and normalized fields to new records.
- Build read/write adapters so old apps keep working.
- Migrate one collection at a time in staging.
- Compare old and new totals/statuses before cutover.

## Phase 4 — Core backend services
- Catalog and merchant branches.
- Unified order creation and status engine.
- Dispatch and rider assignment.
- COD and financial ledger.
- CMS/configuration and admin audit logs.

## Phase 5 — App integration
- Merchant app first, then Rider app, then Customer app.
- Keep old endpoints/collections until every app version is compatible.
- Use feature flags and staged rollout.

## Phase 6 — Production release
- Backup immediately before release.
- Deploy rules/functions in a controlled order.
- Monitor errors, order counts, payment reconciliation and delivery status.
- Maintain rollback path.

## Release gate
No production cutover until staging tests pass for:
- customer order placement and cancellation
- merchant order acceptance/rejection/ready flow
- rider assignment/acceptance/delivery stages
- tracking visibility and privacy
- COD reconciliation
- admin permissions
- failed network/retry/idempotency behavior
