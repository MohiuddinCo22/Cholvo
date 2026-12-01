# CHOLVO Backend — Phase 7: Unified User & Merchant API

## Delivered modules
- `functions/_shared/phase7/validation.js`: strict request allowlists, profile patch validation, merchant type validation, ID validation and safe HTTP errors.
- `functions/_shared/phase7/service.js`: profile read/update; merchant registration; verification submission; branch creation; merchant access checks; staff add/deactivate; transaction-backed audit writes.
- `functions/_shared/phase7/handler.js`: authenticated API wrapper, CORS/preflight handling, safe error mapping, JSON parsing and canonical SHA-256 request hashing.

## API routes
All routes require a Firebase ID token in `Authorization: Bearer <token>`.

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/profile` | Read own profile (safe defaults if absent) |
| PATCH | `/api/profile` | Update allowlisted profile fields only |
| POST | `/api/merchants` | Register merchant; requires `Idempotency-Key` |
| POST | `/api/merchants/:merchantId/verification` | Owner submits verification document references |
| GET | `/api/merchants/:merchantId` | Read merchant record when owner or active staff |
| POST | `/api/merchants/:merchantId/branches` | Create branch after merchant activation |
| POST | `/api/merchants/:merchantId/staff` | Add staff by Firebase UID after trusted account lookup |
| DELETE | `/api/merchants/:merchantId/staff` | Deactivate staff membership; owner only |

## Data conventions
- All new documents include `schemaVersion: 1`.
- `users/{uid}` stores only public profile fields; role and permissions are never writable through the profile API.
- `merchants/{merchantId}` is created in `pending_verification` state.
- Owner membership is stored in `merchantStaff/{merchantId}_{ownerUid}`.
- Verification API stores private Storage object paths, never public download URLs. Storage upload rules and document malware/content validation must be configured separately before accepting real documents.
- Staff membership is scoped to one merchant. The API verifies membership and permission for branch creation.
- Merchant status changes to `active` only through a future Admin verification workflow (Phase 12); no self-approval endpoint exists.

## Environment
Uses Phase 5/6 bindings only:
- `FIREBASE_PROJECT_ID`
- `FIREBASE_SERVICE_ACCOUNT_JSON` (Cloudflare encrypted secret)
- `ALLOWED_ORIGINS`

No new secret is required. Never place service-account credentials in frontend apps.

## Security notes and limitations
- Every endpoint authenticates the Firebase ID token and resolves trusted identity server-side.
- Profile writes are allowlisted; caller-supplied role, permissions, ownership and merchant status are rejected.
- Merchant operations enforce owner/staff scope on the server. Staff management is owner-only.
- Merchant registration is idempotent using the `Idempotency-Key` header and a canonical request SHA-256 digest.
- Verification references must be under `merchant-verification/{merchantId}/`; actual Cloud Storage object existence, ownership metadata, MIME inspection and signed upload workflow remain to be implemented.
- Staff add accepts a Firebase UID and verifies that the account exists and is not disabled. It does not expose email lookup.
- Branch listing/update/delete and staff listing/invitation delivery are not included yet. Firestore query/pagination support is not present in Phase 6.
- Cloudflare rate limiting, Firebase Emulator integration, Storage Rules, and live staging tests remain outstanding.
- This package has not been deployed and has made no changes to Firebase or Cloudflare.

## Install and verify
```bash
npm install
npm test
npm run check
```
