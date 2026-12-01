# Phase 11 API Integration Contract

Base: `/api`. All endpoints require `Authorization: Bearer <Firebase ID token>`; missing/invalid ⇒ `401`. Errors: `{ "ok": false, "error": { "code", "message" } }`. CORS allow-list as Phase 7+. Idempotent POSTs require `Idempotency-Key` (8–200 printable ASCII); a malformed/missing key is `400 IDEMPOTENCY_REQUIRED`.

## POST /legacy/parcels  (replaces Merchant/Customer direct `orders`+`tracking` writes)
Headers: `Idempotency-Key`. Creator is decided **server-side**: approved legacy merchant (`merchants/{uid}.blocked === false`) or registered customer (`customers/{uid}`); anyone else ⇒ `403 PARCEL_CREATOR_NOT_ALLOWED`; blocked merchant ⇒ `403 MERCHANT_BLOCKED`.
Body `type:"book"`: `vendor, phone, pickup, drop, customerName, customerPhone, ptype, cod, date, later, hasVoice, photoCount`; `type:"order"`: `name, phone, addr, product, from, hasVoice, photoCount`; optional `tn` (`CHV-XXXXXX`, honoured when free so media uploaded under that TN still matches). Limits identical to legacy rules. Any other field (`status, riderId, merchantUid, ownerUid, createdAt, riderStage…`) ⇒ `400 FIELD_NOT_ALLOWED`. `type:"food"` ⇒ `400 INVALID_PARCEL_TYPE`.
Customer origin: `phone`/`vendor`/`name` are **derived from the customer profile** (client values ignored).
`201 { ok, order:{ trackingNumber, type, status:"Order Received", origin:"merchant|customer" } }` · `409 TRACKING_NUMBER_TAKEN` · same key+body ⇒ replay of the first response.
Writes: `orders/{tn}` (+`ownerUid`, `compatVersion:11`), `tracking/{tn}`, `orderEvents`, audit.


## Customer legacy food-order compatibility

- `POST /legacy/food-orders` — customer only; requires `Idempotency-Key`. The server recomputes `deliveryFee` from `distanceKm` using the existing legacy price table (or accepts the fixed 100 BDT estimate only when distance is unavailable); mismatches are rejected. Body: `{ restaurantId, address, items:[{ menuItemId, qty }], deliveryFee, distanceKm?, note? }`. Customer name/phone, restaurant name/address and menu item names/prices are resolved from Firestore by the server; client-supplied price or identity fields are rejected. The restaurant must be active/open and every menu item available. Creates `foodOrders/{id}`, audit and order event; returns `201 { ok, foodOrder:{ id, status:"placed", foodTotal, deliveryFee, restaurantName } }`.
- `GET /legacy/food-orders` — authenticated owner-scoped list. A legacy merchant profile returns only records with `merchantUid == uid`; a customer returns only records with `customerUid == uid`. Maximum 100 records.
- `POST /legacy/food-orders/{foodOrderId}/cancel` — owning customer only. Only `placed` orders without a tracking number can be cancelled; accepted/rejected/ready orders return `409 FOOD_ORDER_NOT_CANCELLABLE`. Creates audit and order event.

## POST /legacy/food-orders/{foodOrderId}/decision  (replaces Merchant App FoodOrders batch)
Body `{ decision: "accept"|"reject"|"ready", reason? }` (`reason` 3–300 chars, required for reject). Caller: owning merchant (not blocked) or admin; else `403 ORDER_SCOPE_DENIED / MERCHANT_BLOCKED`.
State machine: `placed→accepted|rejected`, `accepted→ready`; otherwise `409 FOOD_ORDER_NOT_PLACED / FOOD_ORDER_NOT_ACCEPTED`. Accept atomically creates `orders/{tn}` (`type:"food"`, `cod = foodTotal + deliveryFee`, `ownerUid = customerUid`, `foodOrderId`) + `tracking/{tn}` and sets `foodOrders.tn`. Naturally idempotent: repeat accept ⇒ `200 {replayed:true, trackingNumber}`; concurrent accepts ⇒ one order; a customer cancel racing an accept never yields accepted+cancelled.
`201|200 { ok, foodOrderId, status, trackingNumber }`.

## POST /deliveries/dispatch  (extended)
Headers: `Idempotency-Key` (**required**). Body: `riderUid` + **exactly one** of `merchantOrderId` | `trackingNumber`; other fields ⇒ `400 FIELD_NOT_ALLOWED`; both/none ⇒ `400 DISPATCH_TARGET_REQUIRED`; bad TN ⇒ `400 INVALID_TRACKING_NUMBER`.
Auth: `merchantOrderId` — merchant owner / staff `orders.manage` / admin (unchanged). `trackingNumber` — **admin only** (`403 DELIVERY_SCOPE_DENIED`).
Errors: `404 LEGACY_ORDER_NOT_FOUND`, `409 ORDER_NOT_READY_FOR_DISPATCH` (legacy status must be "Order Received"; Phase 9 must be `accepted`), `409 ORDER_ALREADY_DISPATCHED`, `409 ORDER_ALREADY_DELIVERED`, `409 RIDER_BUSY`, `409 RIDER_UNAVAILABLE` (not active+online+login-linked), `409 IDEMPOTENCY_KEY_REUSED`.
`201 { ok, delivery:{ deliveryId, merchantOrderId|null, trackingNumber|null, source:"merchant_order|legacy_order", riderUid, status:"offered" } }`. Offer TTL 90 s.

## Rider delivery actions (rider must own the delivery, else `403 DELIVERY_SCOPE_DENIED`; admin cannot act as rider)
- `POST /deliveries/{id}/decision` `{decision:"accept"|"reject", reason?}` — late response ⇒ `expired`.
- **`POST /deliveries/{id}/stage`** `{stage:"going_to_pickup"|"arrived_pickup"|"going_to_customer"}` — strictly sequential (`accepted→going_to_pickup→arrived_pickup`; `picked_up→going_to_customer`), else `409 INVALID_DELIVERY_STAGE`.
- `POST /deliveries/{id}/pickup` — from `accepted`. `POST /deliveries/{id}/complete` `{recipientName?, proofStoragePath?}` — from `picked_up`. Proof mandatory for Phase 9 deliveries; for legacy deliveries optional unless `LEGACY_DELIVERY_PROOF=required`; if given it must be `delivery-proof/{deliveryId}/…` and is verified in private Storage.
- If a legacy order was cancelled/returned/delivered/reassigned meanwhile, the action returns **`409`** with `error.code` ∈ `ORDER_CANCELLED | ORDER_ALREADY_DELIVERED | ORDER_REASSIGNED | LEGACY_ORDER_MISSING`; the delivery is closed as `cancelled` and the rider freed.

## GET /riders/me
`200 { ok, rider:{ riderUid, status, online, verification, source:"canonical|legacy", loginLinked, drift } }`; `404 RIDER_NOT_FOUND`. No name/phone/KYC data.

## Rider lifecycle (existing paths, changed behaviour)
`POST /riders/me` register (writes legacy mirror; only a `rejected` rider may re-register; `201`). `POST /riders/me/verification` submit Storage KYC (also upgrades a legacy PENDING doc). `POST /admin/riders/{uid}/verification` `{decision:"approve"|"reject", reason?}` admin only; `409 KYC_NOT_SUBMITTED` without evidence. `POST /riders/me/status` and `/location` accept legacy-approved riders (upgraded in place) and mirror `isOnline` / `lat,lng` (location mirror ≤ once per 20 s).

## GET /orders/{orderId}/tracking
Phase 9 id ⇒ unchanged `{orderId, kind:"order", deliveries[]}` (403 for other customers).
`CHV-…` ⇒ `200 { orderId, kind:"legacy_order", trackingNumber, status, times, updatedAt, access:"admin|merchant|owner|phone_match", deliveries:[{deliveryId,status,stage,updatedAt,location|null}] }`; unauthorised or unknown ⇒ `404 ORDER_NOT_FOUND`. `location` only for access ≠ `phone_match`, accepted/picked_up, presence ≤ 120 s old.
