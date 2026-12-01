# Firebase Emulator suites (Firestore + Storage rules)

**Status: NOT VERIFIED in the authoring environment.** No Firebase CLI, no Java-backed emulator and no network were available, so none of these suites has been executed by the author. A reviewer reported `npm run test:emulator` failing with a Firebase *permission denied*; the exact error text was not available, so the cause is unconfirmed.

## What each suite really tests
| File | Rules it loads | Tests |
|---|---|---|
| `rules.test.js` | `firestore/firestore.rules.phase2` (**not** Phase 10/11) | 68 |
| `storage.rules.test.js` | `firestore.rules.phase10` + `storage.rules` | 4 |
| `phase11.rules.test.js` (new) | `firestore.rules.phase11` and `firestore.rules.phase11-postcutover` | transitional + post-cutover blocks |

`firebase.json` here now starts the emulator with `firestore.rules.phase11`; each suite still passes its own rules to `initializeTestEnvironment`, which is what actually decides what is tested.

## Run
```
cd rules-tests
npm ci                      # requires package-lock.json (see below) and network
npm run preflight           # diagnoses the usual failure causes; exit 1 = emulator will not run
npm run test:emulator:phase11     # only the Phase 11 rules
npm run test:emulator             # everything (runs preflight first)
```
Use project id `demo-cholvo` (already set): demo projects need no login and touch no real Firebase project. Never pass `--project` of a real project here.

## Preflight checks (and the failure each one explains)
Node version · Java present/version · `node_modules` installed · **`node_modules/.bin/firebase` present and executable** (a non-executable binary after zip/copy/Windows is a classic *permission denied*) · required dev dependencies · lockfile present · **emulator cache directory writable** (`~/.cache/firebase/emulators`; never run firebase with `sudo`) · ports 8080 and 9199 free · rules files present.

## Known setup risks
- **No `package-lock.json`** exists in this directory (could not be generated offline). Installs are not reproducible until one is created on a networked machine: `npm install --package-lock-only` and commit it; then `node ../scripts/verify-lockfiles.mjs`.
- Declared versions (`firebase ^13.1.0`, `vitest ^5.0.5`, `@firebase/rules-unit-testing ^6.0.0`, `firebase-tools ^14.0.0`) **could not be checked against the npm registry** from the sandbox. Confirm with `npm view <pkg> versions` before locking; if one does not resolve, `npm ci`/`npm install` will fail.
- `firebase-tools` downloads emulator jars on first use (network + write access to the cache dir).
- Recent firebase-tools versions need a newer JDK than older ones; check its release notes if the emulator refuses to start.
