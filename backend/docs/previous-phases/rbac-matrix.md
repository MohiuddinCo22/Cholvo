# CHOLVO RBAC and Permission Scope — v1

## Core rule
A role is a coarse capability label, not universal access. Every sensitive action must also verify resource ownership, country/city/merchant/branch scope, account status, and (where relevant) a granular permission.

| Role | Intended scope | Core permissions |
|---|---|---|
| `super_admin` | All platform tenants/countries | Manage platform admins, roles, global settings, audit, all operations |
| `admin` | Explicitly assigned countries/tenants | Admin operations within assigned scope; cannot grant `super_admin` |
| `operations` | Assigned cities/zones | Merchant approval, dispatch, delivery exception handling |
| `finance` | Assigned legal entities/currencies | Payment review, ledger views, settlement and refund approvals |
| `support` | Assigned support queues | View limited customer/order context; create support cases; no money mutation |
| `merchant_owner` | Owned merchant and its branches | Manage merchant profile, staff, catalog, inventory, merchant orders |
| `merchant_staff` | Explicit merchant + branch + permission list | Only assigned catalog/order/branch tasks |
| `rider` | Own rider identity and assigned deliveries | Presence, accept/reject offers, allowed delivery stage transitions |
| `customer` | Own account and own orders | Profile, cart, own order placement/cancellation under policy |

## Authorization evaluation order
1. Verify Firebase ID token cryptographically.
2. Confirm account is active (trusted Auth/Admin lookup or authoritative server-side account status).
3. Resolve role and permission grants from trusted data; never accept role/scope from request JSON.
4. Resolve target resource and compare its country, merchant, branch, owner and assignment.
5. Check action-specific permission.
6. Perform a transaction with expected current state/version.
7. Write an append-only audit/event record.

## Mandatory restrictions
- Only `super_admin` can appoint another `super_admin`; bootstrap must be separately controlled.
- `admin` cannot modify its own role or elevate another user.
- `finance` approval must not be combined with the same actor's initiation for high-risk settlement/refund actions (four-eyes control).
- `support` must not read full identity documents, secrets, payment credentials or precise rider location history.
- Rider can update only an assigned delivery and only a legal next state.
- Merchant staff can never cross merchant/branch boundaries.
- Public tracking exposes only tracking status and coarse milestones; never phone numbers, exact addresses, access codes or private notes.

## Suggested granular permission keys
`merchant.read`, `merchant.update`, `merchant.approve`, `branch.manage`, `staff.invite`, `catalog.read`, `catalog.write`, `inventory.adjust`, `order.read`, `order.accept`, `order.reject`, `order.prepare`, `dispatch.assign`, `delivery.exception`, `finance.read`, `settlement.prepare`, `settlement.approve`, `refund.prepare`, `refund.approve`, `cms.write`, `config.write`, `roles.manage`, `audit.read`.

Do not treat this matrix as implemented until corresponding server checks and automated tests exist.
