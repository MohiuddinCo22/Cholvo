# CHOLVO Phase 11 — Backend Integration & Legacy Compatibility
Read in order: 01 architecture/report → 02 collection mapping → 03 API contract → 04 migration plan → 05 rollback → 06 rules comparison → 07 test results (generated) → 08 remaining tasks → 09 change list → 10 status: completed / remaining / blocked.
**Not deployed. No production/staging resource contacted. The four client apps (Website/admin, Customer, Rider, Merchant) are NOT modified. Emulator NOT run. No lockfile (blocked). Real-jose tests not executed in the authoring sandbox.**
Regenerate the results document from real runs: `node scripts/generate-test-report.mjs`.
Run: `npm test` · `npm run check` · `npm run static-check`. Offline planner: `node scripts/phase11-plan-rider-migration.mjs --input riders.json --out plan.json`.
