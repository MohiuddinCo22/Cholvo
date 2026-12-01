import React, { useEffect } from 'react';
import { App as CapApp } from '@capacitor/app';
import { IS_STAGING } from './firebase.js';
import { useBack } from './back.js';
import { useAppUpdate } from './useAppUpdate.js';
import UpdateView from './UpdateView.jsx';

// THIS APP READS ONLY THE "merchant" ENTRY. (The Rider app reads only "rider".)
const APP_KEY = 'merchant';
const APP_NAME = 'Cholvo Merchant';
// Where app-update.json lives: your Cholvo website (staging build -> staging site, production build -> live site).
const UPDATE_URL = import.meta.env.VITE_UPDATE_URL
  || (IS_STAGING ? 'https://dev-rider-management.cholvo.pages.dev' : 'https://cholvo.pages.dev') + '/app-update.json';

const TEXT = {
  badge: 'নতুন আপডেট', badgeMand: 'জরুরি আপডেট',
  title: 'নতুন ভার্সন এসেছে', titleMand: 'আপডেট করা আবশ্যক',
  lead: 'আরও ভালো অভিজ্ঞতার জন্য Cholvo Merchant অ্যাপ আপডেট করুন।',
  leadMand: 'অ্যাপ ব্যবহার চালিয়ে যেতে এখনই নতুন ভার্সন ইনস্টল করুন।',
  current: 'আপনার ভার্সন', newVer: 'নতুন ভার্সন', notes: 'নতুন কী আছে',
  how: 'Update চাপলে ডাউনলোড পেজ খুলবে। সেখান থেকে APK ডাউনলোড করে খুলুন এবং Install চাপুন। Android অনুমতি চাইলে অনুমতি দিন।',
  now: 'এখনই Update করুন', later: 'পরে (Later)',
};

// Wrap the whole app:  <UpdateGate><App /></UpdateGate>
//   mandatory update -> the app is NOT shown (nothing behind the update screen can be used)
//   optional update  -> a popup over the app, can be closed with "Later" (or the Back button)
export default function UpdateGate({ children }) {
  const { info, dismiss, recheck } = useAppUpdate({ appKey: APP_KEY, url: UPDATE_URL, installed: __APP_VERSION__ });
  useBack(info.mode === 'optional', dismiss);
  useEffect(() => {
    let h = null, gone = false;
    try { Promise.resolve(CapApp.addListener('appStateChange', s => { if (s && s.isActive) recheck(); })).then(x => { if (gone && x) x.remove(); else h = x; }).catch(() => {}); } catch (_) { /* browser preview: no native app events */ }
    return () => { gone = true; if (h) h.remove(); };
  }, [recheck]);

  if (info.mode === 'mandatory') return <UpdateView info={info} text={TEXT} appName={APP_NAME} logo="/cholvo-logo.jpg" />;
  return <>{children}{info.mode === 'optional' && <UpdateView info={info} text={TEXT} appName={APP_NAME} logo="/cholvo-logo.jpg" onLater={dismiss} />}</>;
}
