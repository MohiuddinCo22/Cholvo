import React from 'react';
import { useLang } from './i18n.js';
import { API_BASE } from './config.js';
import { useAppUpdate } from './useAppUpdate.js';
import UpdateView from './UpdateView.jsx';
import './updateStrings.js';

// THIS APP READS ONLY THE "rider" ENTRY. (The Merchant app reads only "merchant".)
const APP_KEY = 'rider';
const APP_NAME = 'Cholvo Rider';
// Where app-update.json lives: your Cholvo website (staging build -> staging site, production build -> live site).
const UPDATE_URL = import.meta.env.VITE_UPDATE_URL || (API_BASE + '/app-update.json');

// Wrap the whole app:  <UpdateGate><App /></UpdateGate>
//   mandatory update -> the app is NOT shown (nothing behind the update screen can be used)
//   optional update  -> a popup over the app, can be closed with "Later"
export default function UpdateGate({ children }) {
  const { t } = useLang();
  const { info, dismiss } = useAppUpdate({ appKey: APP_KEY, url: UPDATE_URL, installed: __APP_VERSION__ });
  const text = {};
  ['badge', 'badgeMand', 'title', 'titleMand', 'lead', 'leadMand', 'current', 'newVer', 'notes', 'how', 'now', 'later'].forEach(k => { text[k] = t('upd.' + k); });

  if (info.mode === 'mandatory') return <UpdateView info={info} text={text} appName={APP_NAME} logo="/cholvo-logo.jpg" />;
  return <>{children}{info.mode === 'optional' && <UpdateView info={info} text={text} appName={APP_NAME} logo="/cholvo-logo.jpg" onLater={dismiss} />}</>;
}
