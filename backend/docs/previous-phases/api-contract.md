# CHOLVO Initial API Contract

All protected endpoints require `Authorization: Bearer <Firebase ID token>`.
The server verifies token signature, issuer, audience, expiry and revocation, then checks explicit role and scope.
Use JSON request/response bodies and stable machine-readable error codes.

## Health
- `GET /api/health`
- Public, no sensitive configuration returned.
- Returns service name, API version and status.

## Identity / administration
- `GET /api/me` — current verified identity and effective role/scope.
- `POST /api/admin/users/{uid}/roles` — super_admin only; assign role and scope.
- `GET /api/admin/audit-logs` — permission-scoped audit view.

## Merchants
- `POST /api/merchants` — submit onboarding request.
- `POST /api/admin/merchants/{merchantId}/approve` — admin/operations.
- `PATCH /api/merchants/{merchantId}` — owner/staff with scoped permission.
- `POST /api/merchants/{merchantId}/branches` — owner/staff with branch permission.

## Catalog
- `POST /api/catalog/products`
- `PATCH /api/catalog/products/{productId}`
- `POST /api/catalog/products/{productId}/publish`
- `POST /api/catalog/products/{productId}/inventory-adjustments`

## Orders
- `POST /api/orders/quote` — server calculates item totals, tax, fees and discounts.
- `POST /api/orders` — validates quote and creates order idempotently.
- `GET /api/orders/{orderId}` — access checked by customer/merchant/rider/admin scope.
- `POST /api/orders/{orderId}/cancel`
- `POST /api/orders/{orderId}/events` — allowed transitions only; actor and role checked.

## Dispatch
- `POST /api/admin/deliveries/{deliveryId}/assign`
- `POST /api/rider/deliveries/{deliveryId}/accept`
- `POST /api/rider/deliveries/{deliveryId}/stage`
- `POST /api/rider/presence` — rate-limited location/online update.

## Finance
- `POST /api/payments/intents`
- `POST /api/webhooks/payments/{provider}` — provider signature verification required.
- `POST /api/admin/settlements/{settlementId}/approve`
- `POST /api/admin/refunds/{refundId}/approve`

## CMS
- `GET /api/app-config?platform=customer&country=BD`
- `PATCH /api/admin/app-config/{configId}`
- `POST /api/admin/cms/banners`

## Required safeguards
- Validate request schema and field lengths.
- Enforce idempotency for order creation, payment callbacks and ledger posting.
- Use server-side pricing and fee calculations.
- Use transactions/batched writes where consistency is required.
- Rate-limit OTP, login-adjacent and public endpoints.
- Keep public tracking responses free of phone numbers, exact personal addresses and private notes.
