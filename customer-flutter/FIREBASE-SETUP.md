# Customer Flutter Firebase setup

## Confirmed staging target

The existing CHOLVO web Customer App selects this staging Firebase project by default:

- Firebase project ID: `cholvo-staging`
- Firebase Auth email identity: `<normalized-phone>@cholvo.app`
- Customer profile collection: `customers/{firebaseAuthUid}`
- Android package ID: `app.cholvo.customer`
- iOS bundle ID: `app.cholvo.customer`

The existing web configuration also identifies the production project as `chovo-35252`. Do not use production for Flutter development or tests.

## Existing identity and data contract

- Input phone format: Bangladesh `01XXXXXXXXX`.
- Firebase Auth email: `<phone>@cholvo.app`.
- Profile document: `customers/{uid}`.
- Profile fields on signup: `name`, `phone`, `address`, `addresses`, `createdAt`.

The Flutter repository preserves this identity contract. Do not create a second identity scheme or migrate existing accounts to phone-auth without a separate migration plan.

## Generate native staging configuration

Native Android/iOS Firebase app registrations and their generated configuration are not yet present in this repository. Complete this once in Firebase Console / FlutterFire CLI:

1. Open Firebase Console and select **cholvo-staging** (verify the project ID before proceeding).
2. In Project settings, register an Android app with package name `app.cholvo.customer`.
3. Register an iOS app with bundle ID `app.cholvo.customer`.
4. From the repository root, run:

   ```bash
   dart pub global activate flutterfire_cli
   cd customer-flutter
   flutterfire configure --project=cholvo-staging --platforms=android,ios
   ```

5. Confirm the generated `lib/firebase_options.dart` contains the staging project ID `cholvo-staging` for both platforms.
6. Initialize Firebase in the app with `DefaultFirebaseOptions.currentPlatform` before using `CustomerAuthRepository`.
7. Keep generated native config files and app registrations staging-only until the staging tests pass.

Do not add service-account JSON, admin private keys, or other server credentials to this repository or a mobile app. Firebase client config is not a server secret; Firestore rules and backend authorization are the security boundary.

## Firestore security contract

The repository's current `firestore.rules` allows a signed-in customer to create and read only their own `customers/{uid}` profile. Profile creation requires the Auth token email to match `phone@cholvo.app`, matching the Flutter repository.

- Order creation, payment, dispatch, and privileged order state changes must remain backend-controlled.
- Do not let a mobile app write wallet balances or privileged order fields.
- Before porting address updates, retain the current owner-only rule and verify the allowed field list.

## Failure handling

Firebase Auth and Firestore are separate services. Signup now attempts to delete the newly-created Auth user if the customer profile write fails, avoiding an orphaned phone identity. Login signs out if the customer profile cannot be verified. These paths still require emulator/integration testing.

## Current implementation status

- Phone identity normalization and validation: implemented and unit-tested.
- Customer Auth repository: implemented.
- Signup rollback and login profile-verification cleanup: implemented; live Firebase behavior not yet verified.
- Native staging app registration and `firebase_options.dart`: pending Firebase Console / FlutterFire CLI setup.
- Live sign-in/signup tests: pending native staging config and emulator/device test environment.
