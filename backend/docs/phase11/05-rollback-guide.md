# Phase 11 Rollback Guide

Design property: Phase 11 is **additive**. Rolling back never needs deleted data to be restored because nothing is deleted or renamed.

## What Phase 11 writes (and how each is undone)
| Written | Where | Rollback |
|---|---|---|
| New server-only docs | `orderDeliveryLocks`, `idempotencyRecords`, `orderEvents`, `deliveries`, `riderActiveAssignments`, `riderPresence`, `adminAuditLogs` | Leave in place (ignored by legacy). Optional cleanup is a manual, reviewed task. |
| Extra fields on legacy orders | `ownerUid, compatVersion, foodOrderId` (creation) and the same projection fields the legacy admin/rider apps already wrote (`riderId, riderStage, stageTimes.*, status, riderFee…`) | Harmless to legacy code; no action. |
| Rider in-place upgrade | adds `schemaVersion, riderUid, displayName, phone, vehicleType, legacyVehicleType, status, online, verification, migratedFromLegacyAt…`; mirrors `approvalStatus/active/isOnline/name/authUid` | Legacy fields stay valid, so the legacy Rider App keeps working with **no** action. To fully revert, remove the added fields listed per rider in the planner's `rollback.perDocument` (and restore values listed in `restoreFields`, only non-empty in `--strict`). |
| `config/riderCounter` | advanced on approval | Never decrement (would reuse a rider code). |
| `foodOrders` | `tn, decidedBy, decidedAt, decisionReason` | Harmless. |

## Rollback levels
1. **Client only** — flip the app feature flag back to legacy writes (works while rules are transitional).
2. **Backend** — redeploy the previous Cloudflare build (git tag before Phase 11 = `bbdeb8f phase10 baseline`). Legacy projection fields remain valid; in-flight `deliveries` are ignored by legacy apps. Re-dispatch in the legacy admin panel if a delivery was mid-flight.
3. **Rules** — redeploy `firestore.rules.phase11` (undo post-cutover) or the legacy reference file. ⚠ Rolling back to the **legacy** rules makes `admin@cholvo.com` admin by e-mail again; it also drops role-claim admins for the new API → ensure that account still exists and is unchanged. Rolling back **forward** (to Phase 10/11 rules) requires admin claims (Step 2).
4. **Website** — restore the original `create-rider.js`/`firebase.json`. ⚠ The original creates APPROVED riders without KYC (the defect Phase 11 removes); prefer rolling back only if admin onboarding is blocked, and re-run the planner afterwards.

## In-flight handling
- Offers expire in 90 s; stale locks (expired/cancelled/reassigned) are reclaimed automatically on the next dispatch.
- Legacy order cancelled by a merchant after dispatch: the rider's next action returns `409 ORDER_CANCELLED`, delivery closed, rider freed.
- Never delete `idempotencyRecords` while clients may still retry.

## Backup before any production step
Firestore export of `orders, tracking, riders, riders/*/docs, merchants, foodOrders, config, customers` and a rules/indexes snapshot. Rehearse restore on staging.
