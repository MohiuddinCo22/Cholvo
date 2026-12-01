# Source basis and scope

The candidate was derived from `firestore.rules` and `rules-tests/rules.test.js` inside the user-provided `Cholvo-main (5).zip` website source archive. The legacy rules were copied without intentional edits to `firestore.rules.legacy-reference`; the candidate changes the admin identity helper to custom claims. The existing test suite was adapted to authenticate its admin fixture with `role: super_admin`, then three focused role tests were appended.

No live Firebase Console, deployed rules, production database, Cloudflare account, or billing configuration was accessed. No deployment or database mutation was performed.
