# Rules test suites: scope and ownership

CHOLVO currently has two separate Firebase Rules test suites. They are **not interchangeable** and must not be reported as one combined test result.

## Backend suite (current backend validation)

Location: `backend/rules-tests/`

- Tests the backend's current Firestore and Storage rules, including Phase 10 and Phase 11 variants loaded directly by the individual test files.
- Run from the repository root with `npm run test:emulator`, or from `backend/` with `npm run test:emulator`.
- This is the suite used by `.github/workflows/backend-validation.yml`.
- CI currently runs the emulator tests against the demo project ID `demo-cholvo`; it does not deploy rules to a real Firebase project.

## Root suite (legacy / separate rules baseline)

Location: `rules-tests/`

- Contains a separate older Firestore Rules test suite and its own package manifest/lockfile.
- It is **not** run by the root `npm test`: `scripts/run-tests.mjs` explicitly excludes directories named `rules-tests` and only discovers tests under `backend/`, `customer-app/`, `merchant-app/`, and `rider-app/`.
- Its rules baseline and purpose must be reviewed before it is re-enabled. Do not assume its results validate the current backend Phase 11 rules.
- Run it explicitly from this directory with `npm install` (first time only) and `npm test`, after confirming which root Firestore Rules file it is intended to validate.

## Reporting rule

Always report the suite name, rules version/file, emulator project ID, and test count. A passing Backend suite does not mean the legacy Root suite passed, and a passing Root suite does not validate current backend rules. Neither emulator suite deploys Firebase Rules.
