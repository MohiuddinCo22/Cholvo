# Phase 11 Migration Plan (staging first — NOTHING below has been executed)

Principles: additive only · no collection/document deleted · legacy apps keep working at every step · each step is reversible (see rollback guide) · production is touched last, by a human, after staging sign-off.

## Step 0 — Verify the target (blocking)
`cholvo-staging` is referenced by the website `.firebaserc`/`env.js` but was **not verified** as safe. Production id in the repo: `chovo-35252`.
Verify billing owner, data contents, who else uses it. Then, before any firebase CLI command:
`CHOLVO_VERIFIED_NON_PRODUCTION_PROJECT=<id> node scripts/assert-safe-firebase-target.mjs --project <id>` (exit 0 required; production id is always refused). If staging is not safe, create a dedicated project.

## Step 1 — Dry-run rider planning (offline)
Export `riders` (and optionally `riders/*/docs` doc-id lists) with your admin backup, then
`node scripts/phase11-plan-rider-migration.mjs --input riders.json --out plan.json` (add `--strict` to see the demotion variant). Review: counts per target status, `approved_without_kyc_evidence`, `duplicate_phone`, `reconcile_required`, riders without login. The plan contains no PII.
*Eager migration is optional:* riders are upgraded in place lazily on their first server write (status toggle, location, KYC submit/review). No apply script is shipped by design; if you want eager upgrade, write it from the plan's `addFields` list and test it on staging first.

## Step 2 — Admin identity (prerequisite for the new rules)
Provision role claims for the existing admin account(s) with `scripts/set-admin-role.mjs` (Phase 5) and verify `GET /api/me` shows the role. **Do this before deploying any Phase 10/11 rules**, otherwise the legacy admin panel (e-mail-based) is locked out.

## Step 3 — Deploy backend Phase 11 to staging; keep legacy rules
Env: existing Phase 10 vars; optional `LEGACY_DELIVERY_PROOF=optional|required`. Commit lockfiles first (`npm install --package-lock-only` in the root and in `rules-tests`, then `npm run verify:lockfiles`) and install with `npm ci`. Run `npm test`, `npm run check`, `npm run static-check`; run `npm run preflight:emulator` and then `npm run test:emulator:phase11` / `npm run test:emulator` — **not run in the authoring sandbox (blocked)**.

## Step 4 — Rules (staging)
Deploy `firestore.rules.phase11` (transitional). Run emulator tests. Website `firebase.json` already points to it (patch). Do **not** apply post-cutover yet.

## Step 5 — Website
Apply `patches/website/` (`create-rider.js`, `_lib/rider-doc.js`, `firebase.json`). Verify on staging: admin creates rider → PENDING → cannot go online → KYC → admin approve → active.

## Step 6 — Client releases (order matters)
1. **Rider App**: use `/riders/me/status|location`, `/deliveries/*` (+`/stage`), `/riders/me/verification` + Storage KYC upload. 2. **Admin panel**: assign via `/deliveries/dispatch` (send `Idempotency-Key`), approve via `/admin/riders/*/verification`, then trigger `notify-rider`. 3. **Merchant App**: `/legacy/parcels`, `/legacy/food-orders/*/decision`. 4. **Customer App**: `/legacy/parcels` (authenticated bookings) and `GET /orders/{TN}/tracking`. Ship each behind a flag so it can fall back to legacy writes while rules are transitional.

## Step 7 — Cutover
When telemetry shows no legacy client writes for the guarded paths for an agreed period, deploy `firestore.rules.phase11-postcutover` to staging, re-run emulator tests, then (separately approved) production.

## Step 8 — Sunset
Remove public `tracking/{tn}` read after old Customer App builds are retired.

## Exit criteria per step
Tests green · emulator green · smoke: parcel create → dispatch → accept → stages → pickup → complete shows identical status in legacy admin, Merchant App and Customer App · no duplicate delivery under double-click · rollback rehearsed on staging.
