# CHOLVO Merchant App — Phase 11 Food Order API Integration

## Changes

- Merchant food-order list now calls owner-scoped `GET /api/legacy/food-orders` and refreshes every 12 seconds.
- Accept, reject and ready actions call `POST /api/legacy/food-orders/{foodOrderId}/decision`.
- The backend is responsible for the atomic creation of the legacy delivery order and tracking record on acceptance.
- The app no longer writes `orders/{tn}`, `tracking/{tn}` or `foodOrders/{id}` during these food-order decisions.
- Merchant API origin supports `VITE_API_BASE`, `VITE_API_BASE_STAGING` and `VITE_API_BASE_PRODUCTION` build-time settings.

## API prerequisites

The Phase 11 backend must be deployed to a verified staging API origin before using these changes. Tracking status display still reads the merchant-visible legacy `tracking/{tn}` document and is a later API migration item.

## Remaining

- Full Vite/Android build and live staging API test.
- Verify merchant authentication claims and the legacy `merchants/{uid}.blocked === false` profile in staging.
- Move merchant tracking reads to an authenticated backend endpoint in a later step.
