# Cholvo Rider v0.4.0 — what changed

1. **Splash** (`src/Splash.jsx`) — white (same as logo picture), logo in the centre with animation. Native Android launch screen matches it (`android-res/drawable/splash.xml`).
2. **Login / Forgot password** (`src/auth.jsx`, `src/ui.css`) — new clean design: icons, show/hide password, language switch, gradient button.
3. **Settings → Diagnostics** (`src/diagnostics.jsx` + Android plugin `android-src/.../CholvoDiagPlugin.java`).
   Each tap on **Check** tests the next item: internet → background → auto start → battery → current location → notification link refresh → new-order notification (sends a real test alert) → order alert sound → date/time → live location sharing. All OK → **Back**.
4. **New-order popup** (`src/OrderPopup.jsx`, `src/alertSound.js`) — looping sound + vibration, pickup address, delivery address, delivery charge, COD, 60-second ring timer, Accept / Decline. Timer end = auto decline (admin sees "REJECTED by rider").
5. Server: `functions/api/notify-rider.js` (in the dev project) now also sends pickup/drop/charge and expires the push after 60 s.

Sound: put your file at `notification-sound/order_alert.mp3` — the build uses it for BOTH the phone notification and the popup.
