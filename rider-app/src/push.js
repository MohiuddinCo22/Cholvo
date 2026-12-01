import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { updatePushToken } from './riderApi.js';

// Push notifications (Firebase Cloud Messaging) for new orders.
// Once the rider is approved the app asks for permission, makes the "orders_v2" alert channel (loud, pops up) and
// saves this phone's token on riders/{uid}.fcmToken. The backend dispatch engine uses it for automatic and manual offers.
// Only runs inside the installed Android app, not in a browser.
export function usePush(uid) {
  useEffect(() => {
    if (!uid || !Capacitor.isNativePlatform()) return undefined;
    const handles = [];
    let dead = false;
    (async () => {
      try {
        const sound = import.meta.env.VITE_NOTIF_SOUND || undefined;   // optional own sound, see SETUP-NOTES
        if (Capacitor.getPlatform() === 'android') {
          await PushNotifications.createChannel({ id: 'orders_v2', name: 'New orders', description: 'New delivery requests', importance: 5, visibility: 1, vibration: true, lights: true, ...(sound ? { sound } : {}) });
        }
        let p = await PushNotifications.checkPermissions();
        if (p.receive !== 'granted') p = await PushNotifications.requestPermissions();
        if (p.receive !== 'granted' || dead) return;
        handles.push(await PushNotifications.addListener('registration', tok => {
          updatePushToken(tok.value).catch(() => {});
        }));
        handles.push(await PushNotifications.addListener('registrationError', () => {}));
        await PushNotifications.register();
      } catch (_) { /* no Google services in this build: the app still works, only push is off */ }
    })();
    return () => { dead = true; handles.forEach(h => h && h.remove && h.remove()); };
  }, [uid]);
}

// Asks Google for the phone's push address again, saves it on riders/{uid} and checks it was saved. Used by Diagnostics.
// Resolves { ok, reason }.
export async function refreshPushToken(uid) {
  if (!Capacitor.isNativePlatform()) return { ok: false, reason: 'web' };
  try {
    let p = await PushNotifications.checkPermissions();
    if (p.receive !== 'granted') p = await PushNotifications.requestPermissions();
    if (p.receive !== 'granted') return { ok: false, reason: 'denied' };
    const tok = await new Promise((resolve, reject) => {
      let h1, h2;
      const done = (fn, v) => { clearTimeout(tm); h1 && h1.remove(); h2 && h2.remove(); fn(v); };
      const tm = setTimeout(() => done(reject, new Error('timeout')), 20000);
      PushNotifications.addListener('registration', t => done(resolve, t.value)).then(h => { h1 = h; });
      PushNotifications.addListener('registrationError', e => done(reject, e)).then(h => { h2 = h; });
      PushNotifications.register().catch(e => done(reject, e));
    });
    await updatePushToken(tok);
    return { ok: true };
  } catch (e) { return { ok: false, reason: 'fail' }; }
}
