# CHOLVO Mobile Integration Map (Flutter migration)

This document records observed legacy behavior before porting screens. It is a migration contract, not permission to change production data or rules.

## Environments

Legacy apps select Firebase staging unless `VITE_TARGET=production`.

- Staging Firebase Auth domain: `cholvo-staging.firebaseapp.com`.
- Production Firebase Auth domain: `chovo-35252.firebaseapp.com`.
- Staging API base: `https://dev-rider-management.cholvo.pages.dev`.
- Production API base: `https://cholvo.pages.dev`.

The Flutter clients must default to staging. Do not copy credentials from legacy source into new native apps. Register distinct Android/iOS app IDs in the intended Firebase project and generate platform options through FlutterFire CLI. Production must be an explicit release configuration.

## Customer App

### Identity

- Firebase Auth email/password.
- Phone input is normalized Bangladesh mobile `01XXXXXXXXX`.
- Firebase Auth email identity is `<phone>@cholvo.app`.
- Profile document: `customers/{uid}`.
- Signup profile fields: `name`, `phone`, `address`, `addresses`, `createdAt`.

Flutter implementation started:
- `customer-flutter/lib/core/auth/customer_auth_repository.dart`
- `customer-flutter/test/phone_identity_test.dart`

### Existing data and API behavior

- Store discovery: Firestore `restaurants`, filtered by `active == true`.
- Menu: `restaurants/{restaurantId}/menu`, filtered by `available == true`.
- Customer profile/address: Firestore `customers/{uid}`; legacy app directly updates addresses.
- Food order list: authenticated `GET /api/legacy/food-orders`.
- Tracking: authenticated `GET /api/orders/{trackingNumber}/tracking`, refreshed about every 20 seconds.
- Parcel/anything flows use authenticated CHOLVO API calls and require an idempotency key for order creation.
- Route distance uses `GET /api/route` on the configured API base.

### Porting cautions

Do not move order creation, payment, dispatch or privileged status updates into direct Firestore writes. Before porting address/profile writes, verify current Firestore rules and decide whether these should remain client-owned or move behind an API.

## Rider App

### Identity and registration

- Firebase Auth email/password with phone-derived email identity `<phone>@cholvo.app`.
- Rider registration/KYC is handled through authenticated backend APIs.
- KYC image uploads go to private Firebase Storage path `rider-kyc/{uid}/...`, with `ownerUid` metadata.
- Rider API obtains a Firebase ID token and sends it as `Authorization: Bearer <token>`.

### Existing API routes observed

- `GET /api/riders/me`
- `POST /api/riders/me`
- `POST /api/riders/me/verification`
- `GET /api/riders/me/assignments`
- `GET /api/riders/me/wallet`
- `GET /api/riders/me/wallet/transactions?limit=N`
- `PATCH /api/riders/me/status`
- `PUT /api/riders/me/location`
- `PUT /api/riders/me/push-token`
- `POST /api/deliveries/{deliveryId}/decision`
- `POST /api/deliveries/{deliveryId}/stage`
- `POST /api/deliveries/{deliveryId}/pickup`
- `POST /api/deliveries/{deliveryId}/complete`

### Native requirements

- Push: Firebase Cloud Messaging; Android channel `orders_v2`; token is registered with backend.
- Location: foreground/background permission and throttled location updates.
- KYC: camera/gallery or file picker plus private Storage upload.
- Rider diagnostics: legacy custom Android `CholvoDiag` plugin. Flutter replacement requires a native implementation or equivalent plugin; do not silently remove the feature.
- Offer handling must respect backend assignment expiry and must never offer new jobs to busy riders. Active-order capacity remains admin-configurable.

## Merchant App

### Identity

- Firebase Auth email/password with phone-derived identity `<phone>@cholvo.app`.
- Login verifies `merchants/{uid}` exists and is not blocked.

### Existing data and API behavior

- Merchant profile: Firestore `merchants/{uid}`.
- Parcel booking: authenticated API `POST /api/legacy/parcels`, with idempotency key.
- Orders: Firestore `orders` filtered by `merchantUid == uid`.
- Food orders: Firestore `foodOrders` filtered by `merchantUid == uid`.
- Notifications: Firestore `notifications`.
- Merchant registration currently writes `merchantRequests/{mobile}` and `phoneIndex/{mobile}` directly via Firestore batch.
- Menu/store data currently includes direct Firestore writes in legacy UI.

### Porting cautions

Merchant registration and menu/store writes must be reviewed against Firestore rules and server-side validation before porting. Do not copy the legacy EmailJS notification secret-like public identifiers into Flutter. Do not treat client-side visibility as authorization.

## Shared backend rules

- Every protected API call uses a fresh Firebase ID token.
- Keep order ownership and role authorization on the server.
- Use idempotency keys for retryable order-creation requests.
- Do not store service-account JSON, admin credentials or private keys in mobile apps.
- Wallet values remain integer minor units (100 poisha = ৳1); positive balance means company owes rider, negative means rider owes company.
- Rider bKash top-up requests do not mutate wallet balance until admin verifies and approves.
- Preserve staging/production isolation and provide rollback to the existing apps until feature parity and real-device tests pass.

## Current Flutter status

- Three independent Flutter project scaffolds exist.
- Firebase Auth/Firestore packages have been added to all three app manifests.
- Rider additionally has Firebase Storage and Messaging packages.
- Customer phone-derived identity repository and unit tests have been added.
- No Firebase native app configuration has been generated yet.
- No live Firebase login, API integration, push, GPS or native build has been tested.
- Existing React apps, backend, website, production branch and deployments remain unchanged.
