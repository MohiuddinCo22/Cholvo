# Phase 2 staging rollout checklist

## Before staging
- Confirm the staging Firebase project ID and that it is not the production project `chovo-35252`.
- Take a timestamped backup/export of the staging Firestore data and current rules.
- Confirm the exact Firebase Auth UID that is approved to become the first Super Admin.
- Keep the service-account JSON outside the repository and ZIP; use a trusted local terminal or secret manager.

## Test candidate rules
- Run the rules test suite with the Firestore Emulator.
- Confirm the legacy email-only admin test fails as expected.
- Confirm `admin` and `super_admin` custom claims can perform current admin-only operations.
- Test Customer, Merchant and Rider app flows against staging, including signup, order creation, merchant order access, rider status updates, tracking, and payment records.
- Review every failing test and any rule behavior change before deployment.

## Assign claims
- Use `scripts/set-admin-role.mjs` only in a trusted environment with Firebase Admin SDK available.
- Set `CHOLVO_BOOTSTRAP_SUPER_ADMIN_UID` to the specifically approved UID.
- Assign `super_admin` only to that UID; assign `admin` to other approved staff.
- Force a fresh sign-in/token refresh after changing claims.

## Deploy only to staging
- Deploy the candidate rules to the confirmed staging Firebase project.
- Re-run the test suite and smoke-test all three apps.
- Monitor Firebase logs and app behavior.
- Do not deploy to production until staging is stable and a separate explicit production rollout is planned.

## Rollback
- Restore the exact previous staging rules from `firestore.rules.legacy-reference` if the candidate causes a regression.
- If rolling back, understand that the legacy email check becomes active again. Do not leave old and new role provisioning assumptions mixed.
