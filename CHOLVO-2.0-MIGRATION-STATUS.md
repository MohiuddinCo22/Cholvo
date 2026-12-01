# CHOLVO 2.0 Migration Status

Target repository: `MohiuddinCo22/Cholvo`
Working branch: `migration/cholvo-2.0-from-test`
Source repository: `cholvobd/test`
Source branch: `staging/cors-fix`
Last reviewed: 2026-12-01

## Work completed on the migration branch

- Confirmed that the website root files in this repository already match the advanced `website/` source in `cholvobd/test`, including `index.html`, `admin.html`, `env.js`, `admin-api.js`, `_redirects`, `privacy.html`, styles, scripts, media, download pages, banners, and Cloudflare Pages Functions.
- Confirmed that the existing Firebase config and Firestore indexes match the advanced website source.
- Synchronized root `firestore.rules` with `cholvobd/test/website/firestore.rules`. The source version includes the food-order `pickupLocation` validation and an explicit server-only `dispatchJobs` rule.
- The branch's `.firebaserc` currently selects `cholvo-staging`; this is retained. No Firebase deployment was run.

## Important: not deployed

No changes were made to the protected `main` branch, Cloudflare production deployment, Firebase production data, or live Firestore rules. The synchronized Firestore rules are only committed to this migration branch and have not been deployed.

## Validation still required before production cutover

1. Run the Firestore Emulator rules suite against the synchronized rules. The existing `rules-tests` suite must be executed; this migration has not claimed a passing result.
2. Verify the actual Cloudflare Pages build root and preview deployment for this branch.
3. Confirm that the API base URLs in `env.js` point to the intended currently deployed staging and production backend projects. Do not guess or replace these endpoints without verifying the Cloudflare projects.
4. Complete the staging end-to-end checks for Admin login/API, customer food ordering, merchant order handling, rider KYC, wallet/payment, dispatch offers/timeouts, and rider delivery lifecycle.
5. Resolve the remaining app/backend launch blockers documented in `CHOLVO-REPOSITORY-AUDIT-2026-11-30.md` in `cholvobd/test`. This repository migration alone does not make the whole platform launch-ready.

## Source of truth

The advanced implementation remains `cholvobd/test` branch `staging/cors-fix`. This branch is a safe migration/preview target, not the final production release.
