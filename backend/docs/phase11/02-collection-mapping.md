# Legacy → New Collection Mapping (Phase 11)

Source of truth in code: `functions/_shared/compat/collection-map.js` (a test asserts every top-level collection in the legacy rules is mapped).
Strategies: **keep-legacy** (no canonical twin yet) · **shared-collection** (same name, two shapes, classify by discriminator) · **projection** (canonical is truth, legacy fields server-written) · **bridge** (legacy record accepted through a server endpoint).

| Legacy | Canonical / Phase 9-10 | Strategy | Discriminator | Notes |
|---|---|---|---|---|
| `orders/{CHV-XXXXXX}` | `orders/{32hex}` + `deliveries` | shared-collection | id regex `^CHV-[A-HJ-NP-Z2-9]{6}$` vs 32-hex + `schemaVersion` | Legacy parcel/anything/food orders stay. Dispatch by `trackingNumber`. |
| `tracking/{tn}` | `orders/{tn}.status` + `deliveries` | projection | id = TN | Kept in step by server; new clients use the tracking API. |
| `orders/{tn}/statusHistory` | `orderEvents` | projection | subcollection | Same `{stage,by,role,at}` shape + `source:"api_phase11"`. |
| `riders/{uid}` | `riders/{uid}` | shared-collection | legacy: no `status`, has `approvalStatus`; canonical: string `status` | uid preserved. Canonical `status` authoritative; mirrors written by server. |
| `riders/{uid}/docs/*` | `verification.documents` (Storage `rider-kyc/`) | keep-legacy | subcollection | Used as KYC evidence for legacy sign-ups. |
| `riderPayments` | Phase 12 ledger | keep-legacy | — | Untouched. |
| `merchants/{uid}` `{blocked}` | `merchants/{id}` `{ownerUid,status}` | shared-collection | `ownerUid` string or `schemaVersion` ⇒ canonical | `normalizeMerchant()` → `{merchantId, ownerUid, active}`. Legacy active ⇔ `blocked === false`. |
| `foodOrders/{id}` | `orders`+`merchantOrders` | bridge | — | Merchant decision via `/legacy/food-orders/{id}/decision`. |
| `restaurants`, `restaurants/*/menu` | `merchants/branches/products` | keep-legacy | — | Catalog migration = Phase 12. |
| `customers/{uid}` | future users | keep-legacy | — | Identity preserved (`<phone>@cholvo.app`). |
| `config/riderSystem`, `config/riderCounter` | — | keep-legacy | — | Read/advanced by server for `riderFee` / `riderCode`. |
| `merchantRequests, phoneIndex, passwordResets, banners, notifications, private` | — | keep-legacy | — | Untouched. |
| (new) `deliveries` | Phase 10 | shared | `source: merchant_order \| legacy_order` | Adds `orderKey, trackingNumber, stage`. |
| (new) `orderDeliveryLocks` | Phase 11 | server-only | id `mo_<id>` / `legacy_<TN>` | One live delivery per order. |
| (new) `idempotencyRecords`, `orderEvents`, `adminAuditLogs`, `riderPresence`, `riderActiveAssignments` | Phase 7–10 | server-only | — | Explicit deny-all in Phase 11 rules. |

## Field maps
**Legacy order → canonical view** (`normalizeLegacyOrder`): `type book→parcel, order→anything, food→food`; pickup name `vendor|from|restaurantName`, pickup address `pickup|from`; drop name `customerName|name`, drop address `drop|addr|address`, drop phone `customerPhone|phone`; `cod`; `ownerUid` (Phase 11+), `ownerPhone` only for customer-origin `book/order` (`merchantUid == null`) and food (`customerPhone`).

**Public status → canonical**: Order Received→confirmed · Picked Up→picked_up · On the Way→in_transit · Dropped Off→arrived_dropoff · Delivered→delivered · Cancelled→cancelled · Returned→returned.

**Delivery stage → legacy `riderStage` / public status**: offered→ASSIGNED · accepted→ACCEPTED · going_to_pickup→GOING_TO_PICKUP · arrived_pickup→ARRIVED_PICKUP · picked_up→PICKED_UP (**Picked Up**) · going_to_customer→GOING_TO_CUSTOMER (**On the Way**) · delivered→DELIVERED (**Delivered**) · rejected/expired→REJECTED.

**Rider canonical → legacy mirror**: pending_verification|verification_submitted→`PENDING` · active→`APPROVED` · rejected→`REJECTED` · suspended→`BLOCKED`; `active = status !== 'suspended'`; `isOnline = status==='active' && online`; `name = displayName`; `authUid = uid`. Vehicle: Cycle→bicycle, Bike→motorcycle, E-bike→other (original kept in `legacyVehicleType`).

**Phones**: legacy `01XXXXXXXXX`; canonical may be `+8801…`; `toLegacyPhone` converts for projections.
