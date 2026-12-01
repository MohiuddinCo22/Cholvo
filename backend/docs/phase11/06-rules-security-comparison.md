# Firestore Rules — Full Security Comparison (legacy ↔ Phase 10 ↔ Phase 11)

Generated with `scripts/compare-rules.mjs` (structural, per `match` path and operation) and pinned by `tests/phase11-rules.test.js`.
**Limit:** this is a static comparison. The rules were **not executed** (no Firebase emulator available in the sandbox). The emulator has **not** been run (blocked). The pre-existing emulator suites do not cover these files (`rules.test.js` loads phase2, `storage.rules.test.js` loads phase10); the new `rules-tests/phase11.rules.test.js` does but has never been executed. Run `npm run test:emulator:phase11` (after `npm run preflight`) before any deployment.

Baseline: the website's deployed-in-repo `firestore.rules` is byte-identical to `firestore/firestore.rules.legacy-reference` (tested).

## A. Legacy → Phase 10
Only the admin identity function changed and three server-only collections were added as deny-all. **No existing allow rule was loosened.** Effect: `admin@cholvo.com` is no longer admin by e-mail; it needs `role` custom claim `admin`/`super_admin` (see `scripts/set-admin-role.mjs`) — otherwise the legacy admin panel loses access when these rules are deployed.

| Change | Path | Operation | Old condition | New condition |
|---|---|---|---|---|
| ADDED | `/deliveries/{deliveryId}` | read | `—` | `false` |
| ADDED | `/deliveries/{deliveryId}` | write | `—` | `false` |
| ADDED | `/riderActiveAssignments/{riderUid}` | read | `—` | `false` |
| ADDED | `/riderActiveAssignments/{riderUid}` | write | `—` | `false` |
| ADDED | `/riderPresence/{riderUid}` | read | `—` | `false` |
| ADDED | `/riderPresence/{riderUid}` | write | `—` | `false` |
| FN CHANGED | `admin()` | — | `request.auth != null && request.auth.token.email == 'admin@cholvo.com'` | `signedIn() && role() in ['super_admin', 'admin']` |
| FN ADDED | `role()` | — | `—` | `signedIn() ? request.auth.token.get('role', '') : ''` |
| FN ADDED | `signedIn()` | — | `—` | `request.auth != null` |
| FN ADDED | `superAdmin()` | — | `—` | `signedIn() && role() == 'super_admin'` |

## B. Phase 10 → Phase 11 transitional (`firestore.rules.phase11`)
Adds explicit deny-all for Phase 11 server-only collections. Client write paths of legacy apps stay open (compatibility window).

| Change | Path | Operation | Old condition | New condition |
|---|---|---|---|---|
| ADDED | `/adminAuditLogs/{logId}` | read | `—` | `false` |
| ADDED | `/adminAuditLogs/{logId}` | write | `—` | `false` |
| ADDED | `/idempotencyRecords/{recordId}` | read | `—` | `false` |
| ADDED | `/idempotencyRecords/{recordId}` | write | `—` | `false` |
| ADDED | `/orderDeliveryLocks/{orderKey}` | read | `—` | `false` |
| ADDED | `/orderDeliveryLocks/{orderKey}` | write | `—` | `false` |
| ADDED | `/orderEvents/{eventId}` | read | `—` | `false` |
| ADDED | `/orderEvents/{eventId}` | write | `—` | `false` |

## C. Phase 11 transitional → post-cutover (`firestore.rules.phase11-postcutover`)
Seven reviewed **restrictions**. Apply only after every client uses the API.

| Change | Path | Operation | Old condition | New condition |
|---|---|---|---|---|
| CHANGED | `/foodOrders/{id}` | update | `admin() \|\| (approvedMerchant() && resource.data.merchantUid == request.auth.uid && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status',` | `admin() \|\| (request.auth != null && resource.data.customerUid == request.auth.uid && resource.data.status == 'placed' && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'updatedAt']) && request.resource.data.status == 'cancelled' ` |
| CHANGED | `/orders/{tn}` | create | `validOrder(request.resource.data) && (request.resource.data.merchantUid == null \|\| (request.auth != null && request.resource.data.merchantUid == request.auth.` | `validOrder(request.resource.data) && request.resource.data.merchantUid == null` |
| CHANGED | `/orders/{tn}` | update | `(admin() && riderOk(request.resource.data)) \|\| riderMayAdvance(tn) \|\| (merchantMayCancel(tn) && request.resource.data.diff(resource.data).affectedKeys().has` | `(admin() && riderOk(request.resource.data)) \|\| (merchantMayCancel(tn) && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'updatedAt', 'cancelledBy']) && request.resource.data.status == 'Cancelled' && request.resource.data.cancelle` |
| CHANGED | `/orders/{tn}/statusHistory/{hid}` | create | `admin() \|\| (riderOwns(tn) && request.resource.data.keys().hasOnly(['stage', 'by', 'role', 'at']) && request.resource.data.stage is string && request.resource.` | `admin()` |
| CHANGED | `/riders/{id}` | create | `admin() \|\| riderSignup(id, request.resource.data)` | `riderSignup(id, request.resource.data)` |
| CHANGED | `/riders/{id}` | update | `admin() \|\| (riderActive() && request.auth.uid == id && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['isOnline', 'lastLocationUpdate', 'la` | `(admin() && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['approvalStatus', 'active', 'isOnline', 'status', 'online', 'verification', 'riderCode', 'approvedAt', 'schemaVersion', 'riderUid', 'authUid'])) \|\| (riderActive() && request.auth.u` |
| CHANGED | `/tracking/{tn}` | update | `admin() \|\| (riderOwns(tn) && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'updatedAt', 'times']) && request.resource.data.statu` | `admin() \|\| (merchantMayCancel(tn) && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'updatedAt']) && request.resource.data.status == 'Cancelled' && request.resource.data.updatedAt == request.time && getAfter(/databases/$(database` |

## Post-cutover restrictions explained
| Rule | What is removed | Replaced by |
|---|---|---|
| `orders` create | approved-merchant branch (`merchantUid == auth.uid`) | `POST /legacy/parcels` |
| `orders` update | `riderMayAdvance` (rider writes stage/status/riderFee) | `/deliveries/*` |
| `tracking` update | rider status writes | server projection |
| `orders/*/statusHistory` create | rider appends | server projection |
| `riders` create | `admin()` direct create | `create-rider.js` (service account, PENDING) |
| `riders` update | admin changing approval/lifecycle fields; rider changing `isOnline/lat/lng` (only `fcmToken` stays) | `/admin/riders/*/verification`, `/riders/me/status|location` |
| `foodOrders` update | merchant accept/reject/ready | `/legacy/food-orders/*/decision` |

## Deliberately NOT tightened (needs follow-up, otherwise old apps break)
- `orders` create with `merchantUid == null` (guests **and** Customer App parcels) and `tracking` create — website guest booking has no authenticated endpoint yet (R4).
- `tracking/{tn}` public `get` — old Customer App builds read it; sunset after the new Customer App is adopted (R6).
- Admin client writes to `orders` (assign rider via `riderOk`) — legacy admin panel still assigns directly until it calls `/deliveries/dispatch` (R3).
- `merchantMayCancel` — no server cancel endpoint for legacy orders yet.
- Storage rules: unchanged by Phase 11.

## Security conclusion
No candidate file adds an `if true`, makes a private collection public, or weakens an existing condition (tested). The transitional file is **at least as strict as Phase 10 everywhere**; post-cutover is strictly stricter. Residual risk during the compatibility window = the same client-write surface that exists in production today.
