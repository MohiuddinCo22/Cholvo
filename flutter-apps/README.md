# CHOLVO Flutter migration foundation

This directory is the isolated Flutter migration track for the Customer, Rider and Merchant apps.

## Safety rules
- Existing `customer-app/`, `rider-app/` and `merchant-app/` React/Vite apps remain the current working apps.
- Do not delete, rename, or replace those apps during the migration.
- Do not connect a production Firebase project or commit Firebase credentials/configuration files.
- Do not change app UI/UX in this foundation phase. The current Flutter screens are intentionally temporary bootstrap screens.
- Migrate one feature at a time only after its API contract and parity tests are documented.

## Apps
- `customer/` — package ID target: `app.cholvo.customer`
- `rider/` — package ID target: `app.cholvo.rider`
- `merchant/` — package ID target: `app.cholvo.merchant`

## Next engineering gates
1. Generate Android/iOS platform projects with the pinned Flutter stable SDK in a controlled branch.
2. Configure Firebase per app using FlutterFire CLI and environment-specific projects; keep generated secrets/config out of commits unless they are explicitly safe public client configuration.
3. Map current backend endpoints, auth flows, Firestore reads/writes and push notification behavior before feature migration.
4. Add API contract tests and Firebase Emulator tests.
5. Port one app at a time and compare behavior with the legacy app before any cutover.

The foundation deliberately does not initialize Firebase yet. This prevents accidental connection to an unknown or production Firebase project.
