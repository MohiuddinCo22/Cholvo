# CHOLVO Admin Panel — Local Preview (Windows 11)

This preview serves the existing Admin Panel files from your own computer. It does not deploy anything and does not change the production site.

## 1. Get the correct branch

Open PowerShell in your local repository folder:

```powershell
git fetch origin
git switch audit/launch-readiness-2026-11-30
git pull origin audit/launch-readiness-2026-11-30
```

If you have not cloned the private repository yet, clone it first using GitHub Desktop or:

```powershell
git clone https://github.com/cholvobd/test.git
cd test
git switch audit/launch-readiness-2026-11-30
```

## 2. Start the local preview

From the repository root (the folder containing the root `package.json`):

```powershell
npm run admin:preview
```

Then open **http://127.0.0.1:4173/admin.html** in your browser.

To stop the server, return to PowerShell and press `Ctrl+C`.

## 3. Important environment and login notes

- On localhost, `website/env.js` selects the existing **cholvo-staging** Firebase project and the configured staging API host. The page should display a red **STAGING** bar.
- This local preview is not a production deployment. Do not change the environment switch to production for testing.
- Admin authentication still requires a valid staging Firebase account with email `admin@cholvo.com`. A production login does not automatically exist in the separate staging Firebase project. If the staging account has not been provisioned, login will fail; an authorized Firebase project administrator must create/enable it through Firebase Authentication.
- The **Rider Wallet → Show Demo Preview** panel is local synthetic data only. It is not written to Firestore or the Wallet API.
- Real dashboard data and other admin actions may be unavailable until staging Firebase rules, API authorization, and test records are configured.
- Do not enter production credentials into a staging page. Never share passwords in chat.

## 4. What this preview does not do

It does not deploy to Cloudflare Pages, create Firebase users, seed Firestore, enable Automatic Dispatch, create real wallet transactions, or approve withdrawals.
