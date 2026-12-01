# Phase 11 Change List (vs Phase 10 baseline commit bbdeb8f)

## Modified existing files
- functions/_shared/firestore/client.js
- functions/_shared/firestore/transaction.js
- functions/_shared/logistics/service.js
- functions/_shared/logistics/validation.js
- functions/_shared/phase7/handler.js
- functions/api/deliveries/dispatch.js
- functions/api/riders/me/index.js
- package.json
- rules-tests/README.md
- rules-tests/firebase.json
- rules-tests/package.json
- tests/phase10.test.js

## New files
- docs/phase11/01-architecture-and-compatibility-report.md
- docs/phase11/02-collection-mapping.md
- docs/phase11/03-api-integration-contract.md
- docs/phase11/04-migration-plan.md
- docs/phase11/05-rollback-guide.md
- docs/phase11/06-rules-security-comparison.md
- docs/phase11/07-test-results.md
- docs/phase11/08-remaining-integration-tasks.md
- docs/phase11/09-change-list.md
- docs/phase11/10-status-completed-remaining-blocked.md
- docs/phase11/README.md
- firestore/LEGACY_REFERENCE.sha256
- firestore/firestore.rules.phase11
- firestore/firestore.rules.phase11-postcutover
- functions/_shared/compat/collection-map.js
- functions/_shared/compat/food-orders.js
- functions/_shared/compat/legacy-schema.js
- functions/_shared/compat/migration-plan.js
- functions/_shared/compat/parcels.js
- functions/api/deliveries/[deliveryId]/stage.js
- functions/api/legacy/food-orders/[foodOrderId]/decision.js
- functions/api/legacy/parcels.js
- patches/website/firebase.json
- patches/website/firestore.rules.phase11
- patches/website/functions/_lib/rider-doc.js
- patches/website/functions/api/create-rider.js
- rules-tests/phase11.rules.test.js
- rules-tests/preflight.mjs
- scripts/assert-safe-firebase-target.mjs
- scripts/compare-rules.mjs
- scripts/generate-test-report.mjs
- scripts/phase11-plan-rider-migration.mjs
- scripts/verify-lockfiles.mjs
- tests/helpers/fake-firestore.js
- tests/phase11-compat.test.js
- tests/phase11-infra.test.js
- tests/phase11-jose.test.js
- tests/phase11-kyc-flow.test.js
- tests/phase11-lockfile.test.js
- tests/phase11-migration.test.js
- tests/phase11-preflight.test.js
- tests/phase11-routes.test.js
- tests/phase11-rules.test.js
- tests/phase11-safety.test.js
- tests/phase11-website.test.js


## Follow-up food-order integration update
- Added `functions/_shared/compat/customer-food-orders.js` for customer food-order creation, owner-scoped listing and customer cancellation.
- Added routes `functions/api/legacy/food-orders.js` and `functions/api/legacy/food-orders/[foodOrderId]/cancel.js`.
- Added regression suite `tests/phase11-customer-food.test.js` for server-side menu pricing, identity derivation, idempotency, cancellation, authorization and list scoping.
- Updated Customer App food checkout, food-order list and cancellation to use authenticated Phase 11 APIs.
- Updated Merchant App food-order list, accept, reject and ready actions to use authenticated Phase 11 APIs.
