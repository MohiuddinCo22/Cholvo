# Customer Flutter Firebase setup

## Existing identity and data contract

The current Customer App uses Firebase Authentication email/password with a phone-derived identity:

- Input phone format: Bangladesh `01XXXXXXXXX`.
- Firebase Auth email: `<normalized-phone>@cholvo.app`.
- Customer profile: `customers/{firebaseAuthUid}`.
- Profile fields written on signup: `name`, `phone`, `address`, `addresses`, `createdAt`.

The Flutter repository in `lib/core/auth/customer_auth_repository.dart` preserves this contract. Do not create a second identity scheme or migrate existing accounts to phone-auth without a separate migration plan.

## Firebase project configuration

The legacy web apps contain separate staging and production Firebase web configurations. Do not copy those values blindly into mobile apps and do not put service-account credentials in this repository.

Before enabling Firebase in a native build:

1. Confirm the intended Firebase project in Firebase Console.
2. Register Android package `app.cholvo.customer` and iOS bundle ID `app.cholvo.customer` in the correct Firebase project(s).
3. Use FlutterFire CLI to generate `lib/firebase_options.dart` for the selected project.
4. Keep staging and production app registrations/configurations separate. Test staging first.
5. Add required native Firebase files through the approved setup process; never commit service-account JSON or private keys.
6. Initialize Firebase with the generated options before using `CustomerAuthRepository`.

## Security boundaries

- Firebase client configuration is not a server secret; Firestore and Storage rules are the security boundary.
- Do not add admin/service-account credentials to a Flutter app.
- Customer-owned data must remain owner-scoped by Firebase UID.
- Order creation, payment, dispatch, and privileged order state changes must go through authenticated backend APIs, not direct Firestore writes.
- Before porting address writes, re-check the current Firestore rules and decide whether to keep or move that write behind the backend.

## Current implementation status

The authentication repository and phone identity unit tests are added. Firebase initialization and live sign-in/signup tests are intentionally not enabled until staging Android/iOS Firebase app registrations and native configuration are available.
