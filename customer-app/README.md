# Cholvo Customer App (super app)

React + Vite + Capacitor + Firebase — same stack, Firebase projects and APK pipeline as your Merchant and Rider apps.
App id `app.cholvo.customer`, name "Cholvo", icon from your icon files.

## Build the APK
1. Create a new PRIVATE GitHub repo, upload this folder's contents.
2. Add the 4 signing secrets (same ones as your other apps; or run "Create signing key" once).
3. Actions > Build APK > Run workflow > `staging` (test) or `production` > download the artifact `cholvo-customer-*`.
   Push to `main` builds a staging APK.

## Backend steps (needed before ordering works)
Replace the two files in `backend/` in your website repo (see `backend/README.txt`) and deploy to staging first.

## What is inside
Home · Browse (restaurants + shops from Merchant App) · Store menu + cart + checkout (COD, distance-based fee) ·
Order Anything (voice / photo / text concierge) · Send Parcel (courier, price calculator) · Orders + live status tracking ·
Track by number · Addresses (+GPS) · Bangla/English · Login/Signup (phone + password, same as website customers).

## Not done yet (needs backend work)
Live rider map (riders' GPS is private in rules), push notifications, online payment (bKash/Nagad/cards), ratings, promo codes.
Merchant App 1.2.0 (separate zip) adds the Food Orders screen and store cover photo.
