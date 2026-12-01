# CHOLVO Backend — Phase 9: Unified Order API

## Status

Implemented in source and covered by automated Node tests. This phase has **not** been connected to Firebase Emulator, Staging, or Production. No remote data was changed.

## Included modules

- `functions/_shared/orders/validation.js` — strict create-order and merchant-decision allowlists.
- `functions/_shared/orders/service.js` — server-side catalog price snapshots, multi-vendor grouping, inventory reservation, merchant decisions, customer cancellation, scoped reads, event history, and audit records.
- `functions/api/orders.js` — customer order create/list.
- `functions/api/orders/[orderId].js` — customer/admin order read.
- `functions/api/orders/[orderId]/cancel.js` — cancellation while awaiting merchant confirmation.
- `functions/api/orders/[orderId]/events.js` — customer/admin event history.
- `functions/api/merchant-orders.js` — merchant-scoped order list.
- `functions/api/merchant-orders/[merchantOrderId]/decision.js` — merchant accept/reject.

## API contract

All routes require a valid Firebase ID token except preflight requests. Order creation requires an `Idempotency-Key` header. The server calculates item prices from current catalog documents; client-supplied price, subtotal, delivery fee, discount, or total fields are rejected.

| Method | Route | Access |
|---|---|---|
| POST | `/api/orders` | Customer; idempotency required |
| GET | `/api/orders` | Authenticated user's own orders |
| GET | `/api/orders/:orderId` | Owning customer or admin |
| GET | `/api/orders/:orderId/events` | Owning customer or admin |
| POST | `/api/orders/:orderId/cancel` | Owning customer or admin; only while pending merchant confirmation |
| GET | `/api/merchant-orders?merchantId=...` | Merchant owner, `orders.read` staff, or admin |
| POST | `/api/merchant-orders/:merchantOrderId/decision` | Merchant owner, `orders.manage` staff, or admin |

## Create request example

```json
{
  "items": [
    { "productId": "product-000001", "quantity": 2 },
    { "productId": "product-000002", "variantId": "variant-000001", "quantity": 1 }
  ],
  "deliveryAddress": {
    "recipientName": "Customer",
    "phone": "+8801700000000",
    "addressLine": "Road 1, Chattogram",
    "cityId": "city-0000001"
  },
  "paymentMethod": "cod",
  "customerNote": "Please call on arrival"
}
```

Never send a trusted price from the client. `productId`, optional `variantId`, and `quantity` are the only allowed item fields.

## Data model

- `orders/{orderId}` — customer-owned parent order, price snapshots, order type, merchant suborder summary, delivery address, payment state, and reserved-stock references.
- `merchantOrders/{merchantOrderId}` — one merchant/branch-specific suborder with immutable item price snapshots and merchant decision state.
- `orderEvents/{eventId}` — append-only lifecycle events.
- `inventory/{stockId}` — if a stock record exists for the ordered item, available stock is reserved in the same Firestore transaction. Cancellation/rejection releases those reservations.

All new order documents use `schemaVersion: 1`. Product prices are converted to integer minor units during calculation to avoid floating-point total errors. All items in one order must share a currency and one product type. `physical` catalog items map to order type `commerce`; `food`, `service`, and `rental` remain their own order types.

## Lifecycle implemented

- Create: `pending_merchant_confirmation`.
- Merchant accepts: the merchant suborder becomes `accepted`; the parent becomes `confirmed` only after all merchant suborders accept.
- Merchant rejects: the parent becomes `merchant_rejected`, sibling merchant suborders are cancelled, and stock reservations are released.
- Customer/admin cancels: allowed only while the parent is `pending_merchant_confirmation`; all merchant suborders are cancelled and reservations are released.

The event collection records creation, merchant decisions, and cancellation. Historical orders are not deleted.

## Pricing and payment boundary

This phase snapshots product/variant prices and calculates the subtotal on the server. It deliberately does **not** calculate delivery charge: `pricing.deliveryFee` is `null`, `pricingStatus` is `awaiting_delivery_quote`, and `totalBeforeDeliveryFee` is not a final customer payable total. Road-distance quote integration and final delivery pricing belong to the logistics/pricing phases. `paymentStatus` remains `unpaid`; choosing `online` does not create or confirm a payment transaction. Payment gateway integration and financial ledger posting are not included in Phase 9.

## Inventory behavior

If the matching `inventory/{branchId}_{productId}_{variantId-or-base}` document exists, its available quantity is checked and reserved atomically. If no inventory document exists, the product is treated as not stock-tracked by this phase. A future rollout should decide whether stock tracking is mandatory for each category before enabling order creation broadly.

## Security and consistency

- Firebase ID token verification remains in the shared handler.
- Customer order reads are scoped to `customerUid`.
- Merchant order reads/decisions require merchant ownership or the exact staff permission (`orders.read` or `orders.manage`).
- A staff member with read-only permission cannot accept/reject an order.
- Catalog prices and currencies are read inside the Firestore transaction; client monetary fields are rejected.
- Product, merchant, branch, variant, and inventory ownership/state are checked server-side.
- Multi-vendor parent and merchant orders, inventory reservations, event, audit record, and idempotency response are committed transactionally.
- Transaction helper enforces all reads before writes; retry-safe callbacks avoid external side effects.
- Audit metadata excludes address/phone and other sensitive customer fields.

## Tests

```bash
npm install
npm test
npm run check
```

Current local result: **60/60 automated tests passed**; JavaScript syntax check passed. Tests include Phase 5–8 regressions plus Phase 9 validation, price tampering rejection, stock reservation/release, multi-vendor grouping, merchant permission checks, order-type checks, event visibility, and cancellation lifecycle.

## Not included yet

- Firebase Emulator and Staging integration tests.
- Delivery quote and road-route pricing.
- Online payment intent/provider callback and payment reconciliation.
- Refunds and immutable finance ledger postings.
- Partial cancellation, post-confirmation cancellation, and returns.
- Order event notification delivery.
- Cursor pagination and order search.
- Category-specific scheduling/booking semantics for rentals and on-demand services.
