# CHOLVO Backend — Cloudflare Pages deployment

This directory is intended to be deployed as a **separate Cloudflare Pages project** from the public website. Cloudflare Pages supports multiple projects from one monorepo, each with its own root directory.

## Pages project settings

Create a new Pages project connected to this repository with these settings:

- Project name: choose a new, unique name such as `cholvo-api-staging` for the first deployment.
- Production branch: keep the existing audited branch for the initial staging project; do not point it at the production branch yet.
- Root directory: `backend`
- Build command: `npm run build`
- Build output directory: `public`
- Node.js version: 22 or later.

The `functions/` directory must remain at the root of this Pages project. Do not move it into `public/`. The `_routes.json` file in `public/` restricts Function execution to `/api/*`; static assets and the API landing page are served as static content.

## Required staging configuration

Set these as Cloudflare Pages runtime secrets/variables for the **staging** environment only:

- `FIREBASE_PROJECT_ID` — must be the explicitly verified non-production Firebase project ID.
- `FIREBASE_SERVICE_ACCOUNT_JSON` — service-account JSON as a Cloudflare secret; never commit it or paste it into chat.
- `FIREBASE_STORAGE_BUCKET` — the verified staging Storage bucket name.
- `ALLOWED_ORIGINS` — comma-separated exact browser origins, for example `https://<staging-website-host>` and `http://localhost:5173` when local browser testing is required.

Do not set production Firebase credentials on this staging project. The backend Firebase target guard is designed to refuse the known production project `chovo-35252` and requires a human-verified non-production project declaration before any Firebase CLI deployment. The Pages runtime itself still requires the configured service account to be scoped to the staging project.

## Verify before mapping a custom domain

1. Deploy this project only to its generated `*.pages.dev` staging hostname.
2. Open `/api/health` and confirm the JSON response reports `ok: true` and `service: "cholvo-api"`.
3. Test authenticated API routes from the staging website and staging apps. Confirm preflight/CORS works for each exact allowed origin.
4. Test rider KYC and delivery-proof upload/metadata verification against the staging Storage bucket.
5. Verify Admin role enforcement, dispatch flows, wallet read APIs, and Firestore indexes/rules using staging data.
6. Only after staging passes should the owner map `api.cholvo.com` to this Pages project and add `https://cholvo.com` (plus `https://www.cholvo.com` only if used) to `ALLOWED_ORIGINS`.

## Production safeguards

- Do not change the existing `website/env.js` API base until the new API host is deployed and verified.
- Do not change DNS or attach `api.cholvo.com` before confirming which existing Pages project currently owns `cholvo.com` and before staging verification.
- Do not deploy production Firebase rules, data migrations, or credentials as part of this Pages setup.
- The dispatch scheduler is a separate Cloudflare Worker in `dispatch-scheduler/`; deploying this Pages project does not deploy the scheduler. Configure and test that Worker separately.

## Known limitation

The scheduler currently runs on a one-minute Cron cadence. It is a watchdog, not a guaranteed 20-second timeout. Do not advertise exact 20-second offer expiry until the dispatch timing design is changed and verified.
