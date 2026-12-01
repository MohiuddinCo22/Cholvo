# CHOLVO Phase 13L — Rider App Offer Expiry Synchronization

## Implemented

- Rider assignment API now returns the authoritative `assignment.offeredAt` and `assignment.expiresAt` values as `riderAssignedAt` and `offerExpiresAt` in the normalized order object for both legacy and canonical merchant-order deliveries.
- Rider App offer countdown now uses the server-provided absolute expiry timestamp. Legacy assignments without an expiry retain a 60-second display fallback only.
- Countdown progress ring uses the actual server offer duration rather than assuming 60 seconds.
- When the countdown reaches zero, the app closes the popup locally and refreshes through its existing assignment poll. It no longer sends a misleading rider-rejection request for a timeout; the backend watchdog remains authoritative for expiring the offer and scheduling retry.
- Added backend assignment API tests asserting the authoritative offer timestamps are included for both legacy and canonical assignment records.

## Verification

- Backend tests: 331 total; 329 passed, 0 failed, 2 skipped.
- `npm run check`: PASS.
- `npm run static-check`: PASS.
- Focused rider assignment tests: 3 passed, 0 failed.
- Rider App production build: NOT VERIFIED — `vite` is not installed in the supplied workspace (`sh: vite: not found`). No dependency installation was attempted because network/dependency availability is not established.

## Important limitations

1. This phase synchronizes the existing Rider App offer popup with the backend expiry contract. It does not complete end-to-end FCM delivery. The app has existing token-registration code, but a verified server-side push sender and real Android notification delivery have not been established in this source audit.
2. The Rider App polls the assignments API every 12 seconds. A newly created 20-second offer may therefore appear late; push notification or a shorter/streaming delivery mechanism is still needed for reliable timely presentation.
3. No Android/iOS build, emulator, physical-device, background-notification, Firebase Emulator, live Firebase, Cloudflare staging, or production test was performed.
4. The backend Cron watchdog is minute-granularity, so an offer may remain in Firestore past its configured expiry until the next watchdog run. The Rider App countdown is display-only; the server remains authoritative when Accept/Reject is submitted.
5. No production deployment was performed. Auto Dispatch remains disabled unless explicitly enabled by Admin.

## Deployment

Not deployed. No production data was changed.
