# Phase 9 API Contract — Unified Orders

Base path: `/api`. Every endpoint requires `Authorization: Bearer <Firebase ID token>` except CORS preflight.

## POST `/orders`

Requires `Idempotency-Key` (8–200 characters).

Request fields:
- `items`: 1–50 entries. Each entry has `productId`, optional `variantId`, and integer `quantity` (1–999).
- `deliveryAddress`: `recipientName`, `phone`, `addressLine`, `cityId`; optional `zoneId`, `latitude` + `longitude`, `instructions`.
- `paymentMethod`: `cod` or `online`.
- Optional `customerNote`.

The endpoint rejects unknown fields and does not accept client prices/totals. It returns `201` with the order snapshot, or an idempotent replay of the original result.

## GET `/orders`

Returns only orders whose `customerUid` equals the authenticated UID.

## GET `/orders/:orderId`

Returns the owning customer's order or an admin-readable order. Other users receive `403`.

## GET `/orders/:orderId/events`

Returns event history after applying the same order ownership check.

## POST `/orders/:orderId/cancel`

Optional body: `{ "reason": "..." }`. Only `pending_merchant_confirmation` orders can be cancelled. This cancels pending/accepted merchant suborders and releases stock reservations recorded on the parent order.

## GET `/merchant-orders?merchantId=:merchantId`

Requires merchant ownership, `orders.read` staff permission, or admin role.

## POST `/merchant-orders/:merchantOrderId/decision`

Request: `{ "decision": "accept" }` or `{ "decision": "reject", "reason": "..." }`.

Requires merchant ownership, `orders.manage` staff permission, or admin role. A rejection rejects the parent multi-vendor order, cancels sibling suborders, and releases stock reservations. Parent order becomes `confirmed` only when every merchant suborder accepts.

## Price and payment semantics

`pricing.subtotal` and item price snapshots are server-calculated from the catalog. `pricing.deliveryFee` remains `null` and `pricing.pricingStatus` is `awaiting_delivery_quote`; `totalBeforeDeliveryFee` is not a final payable amount. `paymentStatus` remains `unpaid` for both `cod` and `online` until payment integration is implemented.
