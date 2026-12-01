# CHOLVO Current-State Audit

## Source archives inspected
- `Cholvo-main (5).zip` — website, admin page, Firestore rules/indexes, Cloudflare Pages Functions.
- `Cholvo-Merchant-App-main (2).zip` — React/Vite/Capacitor merchant app.
- `Cholvo-Rider-App-main (3).zip` — React/Vite/Capacitor rider app.
- `cholvo-merchant-staging.zip` — staging APK only; not source code.

## Confirmed current technology
- Website uses Firebase Authentication/Firestore configuration and Cloudflare Pages Functions.
- Merchant and Rider apps use React 18, Vite, Firebase JS SDK and Capacitor 6.
- Rider app also uses Leaflet and Firebase Cloud Messaging push notifications.
- Existing production Firebase project ID in source: `chovo-35252`.
- Existing staging Firebase project ID in source: `cholvo-staging`.
- Website environment selection differs from app build-time selection. Website uses host detection; apps use `VITE_TARGET`. This must be standardized carefully without changing production behavior.

## Confirmed existing Firestore collections/features
- `orders`, `tracking`, `customers`, `merchants`, `riders`
- `foodOrders`, `restaurants`, `restaurants/{id}/menu`
- `riderPayments`, `notifications`, `config`
- `passwordResets`, `riderOtps`
- `orders/{tn}/statusHistory`, `riders/{uid}/docs`
- Website has a route endpoint using Geoapify.
- Cloudflare functions include rider creation, rider notification, password reset, rider OTP, media and route handling.

## Current app data access
### Merchant app
- Reads `merchants/{uid}`.
- Subscribes to `orders` filtered by `merchantUid`.
- Subscribes to `notifications`.
- Subscribes to `foodOrders` filtered by `merchantUid`.

### Rider app
- Reads `riders/{uid}` and `config/riderSystem`.
- Subscribes to `orders` filtered by `riderId`.
- Updates rider online/location fields.
- Advances delivery stages and writes order status history.
- Reads delivered orders and `riderPayments` for wallet/earnings view.

## Important constraints found in current Firestore rules
- Admin is currently recognized by a hard-coded email (`admin@cholvo.com`).
- Current order type validation is limited to `book`, `order`, `food`.
- Existing rider workflow has explicit stages from `ASSIGNED` through `DELIVERED`.
- Merchant cancellation and rider progression are rule-guarded.
- Public tracking document access is intentionally limited.
- Customer profile is limited to a small set of Bangladesh-oriented fields.
- Existing merchant/business rules are centered around current merchant and restaurant behavior.

## Risks to resolve before production changes
1. Replace hard-coded email admin authorization with role-based authorization (custom claims and server-side checks).
2. Review the existing `create-rider` and `notify-rider` admin proof. They currently infer admin access from ability to list riders; use verified Firebase ID token plus explicit role claims instead.
3. Introduce a versioned order model without breaking current `orders` and `foodOrders` readers.
4. Separate customer-visible product/catalog data from merchant-private operational data.
5. Move balances and settlement calculations to immutable financial ledger entries.
6. Standardize staging/production environment selection across website and apps.
7. Add automated Firestore Rules tests for every role and sensitive action.
8. Define privacy, retention and access policies for rider/customer identity documents and location data.

## Not confirmed from the supplied files
- No separate Customer App source archive was supplied.
- No live Firebase console state, production data export, billing configuration or deployed Cloudflare environment was inspected.
- No production deployment or database mutation was performed.
