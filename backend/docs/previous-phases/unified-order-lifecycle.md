# Unified Commerce Order and Delivery Lifecycle — v1

## One order model
All commerce verticals create an `orders/{orderId}` record with `orderType` such as `food`, `grocery`, `pharmacy`, `fashion`, `electronics`, `general`, `rental`, or `parcel`. Type-specific data belongs in a typed `details` object or a linked vertical record; common payment, customer, merchant, pricing, fulfillment and status fields stay normalized.

## Order record (conceptual)
- Identity: `orderId`, `publicTrackingCode`, `schemaVersion`, `orderType`
- Parties: `customerUid`, `merchantId`, `branchId`, optional `createdByUid`
- Geography: `countryCode`, `cityId`, `serviceZoneId`, `currencyCode`
- Snapshots: customer contact/address snapshot, merchant/branch pickup snapshot
- Pricing: item subtotal, discount, tax, delivery fee, service fee, grand total as integer minor units
- Payment: method, state, COD amount, payment intent reference
- Fulfillment: `fulfillmentType` (`delivery`, `pickup`, `rental_booking`), delivery reference
- State: `orderStatus`, `paymentStatus`, `deliveryStatus`
- Reliability: `idempotencyKey`, `createdAt`, `updatedAt`, `schemaVersion`

## Separate state machines
Order state: `PENDING_PAYMENT` → `PLACED` → `ACCEPTED` → `PREPARING` → `READY` → `COMPLETED`; allowed alternatives include `REJECTED`, `CANCELLED`, `EXPIRED`, `REFUND_PENDING`, `REFUNDED`.

Delivery state: `NOT_REQUIRED` / `PENDING_ASSIGNMENT` → `OFFERED` → `ASSIGNED` → `PICKED_UP` → `IN_TRANSIT` → `DELIVERED`; exception states include `ASSIGNMENT_FAILED`, `DELIVERY_FAILED`, `RETURNING`, `RETURNED`, `CANCELLED`.

Payment state: `UNPAID` → `PENDING` → `AUTHORIZED` / `PAID`; alternatives `FAILED`, `CANCELLED`, `PARTIALLY_REFUNDED`, `REFUNDED`.

These are independent state dimensions. For example, an order can be `READY` while delivery is `ASSIGNED`. Never overload one status field to represent all three.

## Transition rules
- Every transition is a server-validated command, not an arbitrary client field update.
- Check actor, role, ownership/assignment, current state, next-state allowlist and expected version.
- Use Firestore transaction to update current state and append event atomically.
- Event fields: `eventId`, `aggregateId`, `eventType`, `fromState`, `toState`, `actorUid`, `actorRole`, `reasonCode`, `createdAt`, `requestId`.
- Use idempotency keys for create-order, payment callbacks and transition commands.
- Reject stale commands and duplicate event processing safely.

## CHOLVO COD example
For a vendor item price of ৳300 and delivery charge ৳60, the order stores item amount and delivery fee separately. If rider pays the vendor on pickup, record that as a cash-collection/settlement obligation, not as a silent reduction of the rider's wallet. Customer collection, rider payout and merchant payable must reconcile through ledger entries. A prepaid-to-vendor order follows a different settlement path but the same order lifecycle.
