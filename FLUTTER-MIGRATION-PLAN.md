# CHOLVO Flutter Migration Plan

## Goal

Build Android and iOS mobile clients with Flutter while retaining the current React/Capacitor clients until feature parity and production readiness are proven.

## Projects

- `customer-flutter/` — Customer app; application ID `app.cholvo.customer`.
- `rider-flutter/` — Rider app; application ID `app.cholvo.rider`.
- `merchant-flutter/` — Merchant app; application ID `app.cholvo.merchant`.

## Migration sequence

1. Establish isolated Flutter project scaffolds and CI checks.
2. Audit existing Firebase configuration, authentication flows, Firestore reads, API endpoints, push notifications, location, maps, and custom Android diagnostics.
3. Define shared API/authentication contracts without copying secrets or embedding privileged credentials in mobile apps.
4. Migrate Customer features, then Rider and Merchant features in independently testable slices.
5. Add Android and iOS native configuration only after plugin and permission requirements are verified.
6. Run unit/widget tests, Android builds, iOS builds on macOS, staging integration tests, and real-device tests.
7. Switch traffic only after explicit release approval; keep rollback path to existing apps.

## Non-negotiable safety rules

- Existing `customer-app/`, `rider-app/`, and `merchant-app/` remain unchanged during scaffold creation.
- No production Firebase credentials, private keys, or service-account files in source control.
- No production deployment or merge to `main` as part of this migration branch.
- Do not port legacy direct Firestore writes blindly; preserve server-side authorization and business rules.
- Rider dispatch capacity, busy-rider exclusion, offer timeout, wallet minor-unit accounting, and manual bKash verification contracts must remain consistent with backend behavior.
- Rider custom Android diagnostics and push notification behavior require explicit parity tests before replacement.

## Current status

Initial Flutter scaffolds and automated Flutter CI are being added. No production feature has been migrated yet.
