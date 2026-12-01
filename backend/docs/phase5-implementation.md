# Phase 5 implementation notes

## Trust chain
1. Verify Firebase ID token cryptographically with Google Secure Token JWKS.
2. Validate `sub` and `auth_time`.
3. Call Identity Toolkit `accounts:lookup` with service-account OAuth.
4. Reject missing/disabled accounts and tokens older than `validSince`.
5. For privileged roles, read `adminMemberships/{uid}` from Firestore REST.
6. Require active membership, exact role match, and explicit super-admin approval.
7. Return only the trusted identity fields required by downstream authorization.

## Important compatibility behavior
- Existing `/api/me` route and `{ ok, user }` response envelope are preserved.
- Normal users without an elevated role resolve to `customer`.
- Admin-like token roles without active membership now fail closed.
- Phase 3 `requireRole` export is preserved; `requirePermission` is added.
- No legacy collections are renamed or deleted.

## Known follow-up gates
- Add account status policy for merchant and rider entities, not only Firebase Auth disabled status.
- Add granular admin membership provisioning tool with approval/audit workflow.
- Add server-side merchant/branch membership resolver before merchant APIs.
- Add bounded timeout/retry policy and shared OAuth token cache strategy suitable for Cloudflare isolates.
- Add integration tests against Firebase Emulator/staging. Unit tests mock Google endpoints and do not prove IAM/API configuration.
