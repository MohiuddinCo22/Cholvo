# CHOLVO Customer App — Phase 11 Food Order API Integration

## Changes

- Food checkout now posts to `POST /api/legacy/food-orders` with Firebase ID token and an idempotency key.
- The payload sends only restaurant ID, delivery address, menu item IDs/quantities, delivery fee, optional distance and note. Customer identity, restaurant identity and menu item names/prices are resolved by the backend.
- The same idempotency key is retained for retries of an unchanged checkout payload; changing the payload generates a new key.
- Customer cancellation now calls `POST /api/legacy/food-orders/{foodOrderId}/cancel` rather than writing `foodOrders/{id}` from the client.
- Food-order list now polls owner-scoped `GET /api/legacy/food-orders` every 15 seconds. Customer and merchant records are scoped server-side.
- Customer tracking continues to use the authenticated Phase 11 tracking API.

## API prerequisites

The backend must be deployed to a verified staging API origin before this build can be used. `API_BASE` remains the existing environment-configured origin; no deployment or Firebase/Cloudflare resource was changed by this patch.

## Remaining

- Restaurant and menu catalog browsing still reads the existing public Firestore catalog.
- A full Vite/Android build and live staging API test are still required.
- Existing legacy food orders must be checked for the required `customerUid` and `merchantUid` fields.
