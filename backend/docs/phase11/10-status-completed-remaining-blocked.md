# Phase 11 — Status: Completed · Remaining · Blocked

## Completed (implemented AND executed in the authoring sandbox)
- Compatibility adapters, collection map, parcel adapter, food-order bridge, rider identity lifecycle, dual-target dispatch with per-order lock and idempotency, legacy projection, legacy-aware tracking, `GET /riders/me`, `/deliveries/{id}/stage`, nested `patch` primitive — **199 tests in the unified run; 198 pass, 0 fail, 1 skipped (real-jose block, jose absent)**; reviewer-like environment (no website source): 197 pass / 2 skipped.
- Fake-Firestore MVCC harness; mutation-checked race tests.
- Offline rider migration planner (dry-run only), rules comparison tool + pinned static rules tests, Firebase-target guard, website `create-rider.js` patch (PENDING only), KYC flow verified end-to-end against the fake.
- **Corrections made in this revision:** test-results document regenerated from real runs (environment + skip reasons recorded, generator refuses inconsistent numbers); website-rules test split into an always-running checksum check and an optional byte-identity check with an explicit skip reason; routes test no longer needs `module.registerHooks` at import time; emulator preflight; `phase11.rules.test.js` written; lockfile verifier; real-jose test file written.

## Written but NOT executed (verification pending — do not read as passed)
- `tests/phase11-jose.test.js` real-jose block — needs `jose` installed. Its crypto fixtures are verified (independent node:crypto check passes); the `authenticate()` assertions have never run against real jose.
- `rules-tests/phase11.rules.test.js` — needs the Firebase Emulator.

## Blocked (cannot be done in the authoring environment)
| Item | Blocker | Action for you |
|---|---|---|
| **Firebase Emulator run** (existing + new suites) | no Firebase CLI, no network; reviewer's own run failed with *permission denied* (cause unconfirmed) | `cd rules-tests && npm ci && npm run preflight` and send the output if it still fails; then `npm run test:emulator:phase11` |
| **`package-lock.json` (root and rules-tests)** | npm registry unreachable (`ENOTFOUND registry.npmjs.org`); hand-writing one would fabricate integrity hashes | on a networked machine: `npm install --package-lock-only` in both dirs, commit, `npm run verify:lockfiles` |
| **Verify declared dev-dependency versions** | same | `npm view firebase vitest @firebase/rules-unit-testing firebase-tools versions` |
| **Real-jose execution** | `jose` not installed | `npm ci && node --test tests/phase11-jose.test.js` |
| **Verify `cholvo-staging` is non-production** | needs human/console access | `scripts/assert-safe-firebase-target.mjs` flow |
| Deployment of anything | forbidden by instruction | — |

## Remaining (not started; see `08-remaining-integration-tasks.md` for detail)
- **The four client applications are NOT modified** (Website/admin panel, Customer App, Rider App, Merchant App): R3–R7 (admin panel dispatch/approval, website guest-booking endpoint, Rider App API + KYC upload, Customer App tracking/booking, Merchant App parcel/food).
- `authenticate()` returns **503** instead of 401 for expired/forged tokens (documented by a `todo` test; fix after a real-jose run confirms the error classes).
- Server cancel endpoint for legacy orders (R8), KYC policy for admin-created riders (R9), proof default (R10), FCM on dispatch (R11), Phase 9/food-catalog unification (R12), rate limiting + sweeper (R13), optional eager rider upgrade script (R14).
- Apply post-cutover rules only after the clients are switched and the emulator suite is green.
