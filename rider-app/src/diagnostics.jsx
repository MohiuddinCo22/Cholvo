import React, { useEffect, useRef, useState } from 'react';
import { updateLocation } from './riderApi.js';
import { API_BASE } from './config.js';
import { useLang } from './i18n.js';
import { Diag, isNative } from './native.js';
import { refreshPushToken } from './push.js';
import { playAndListen } from './alertSound.js';
import './strings2.js';

const lsGet = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
const AUTOSTART_MAKERS = ['xiaomi', 'redmi', 'poco', 'oppo', 'realme', 'oneplus', 'vivo', 'iqoo', 'huawei', 'honor', 'infinix', 'tecno', 'itel', 'transsion', 'asus', 'letv', 'meizu'];
const getPos = () => new Promise((res, rej) => {
  if (!navigator.geolocation) return rej({ code: 0 });
  navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
});
const ok = msg => ({ state: 'ok', msg });
const addrOf = async (lat, lng, lang) => {   // street address for the "Is this your current location?" question; falls back to coordinates
  const fallback = lat.toFixed(5) + ', ' + lng.toFixed(5);
  try {
    const c = new AbortController(), tm = setTimeout(() => c.abort(), 6000);
    const r = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&lat=' + lat + '&lon=' + lng + '&accept-language=' + (lang === 'bn' ? 'bn' : 'en'), { signal: c.signal });
    clearTimeout(tm);
    const j = await r.json();
    return (j && j.display_name) || fallback;
  } catch (_) { return fallback; }
};
const agoText = (t, ms) => {
  if (!ms) return t('agoNever');
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 1) return t('agoNow');
  if (m < 60) return t('agoMin').replace('{n}', m);
  if (m < 1440) return t('agoHour').replace('{n}', Math.round(m / 60));
  return t('agoDay').replace('{n}', Math.round(m / 1440));
};
const warn = (msg, fix) => ({ state: 'warn', msg, fix });
const bad = (msg, fix) => ({ state: 'fail', msg, fix });

// Each check: id, icon, run(ctx) -> { state: ok | warn | fail, msg, fix?: [{ label, run }], ask?: {...} }
// ctx = { t, uid, rider, S (phone status from the Android plugin, or null), shared (values handed on to later checks) }
const CHECKS = [
  { id: 'internet', icon: 'signal', async run({ t }) {
    if (!navigator.onLine) return bad(t('dm.internet.fail'));
    try {
      const c = new AbortController(), tm = setTimeout(() => c.abort(), 7000);
      await fetch(API_BASE + '/favicon.ico?_=' + Date.now(), { mode: 'no-cors', cache: 'no-store', signal: c.signal });
      clearTimeout(tm);
      return ok(t('dm.internet.ok'));
    } catch (_) { return bad(t('dm.internet.fail')); }
  } },
  { id: 'background', icon: 'refresh', async run({ t, S }) {
    if (!S) return warn(t('diagNative'));
    return S.backgroundRestricted ? bad(t('dm.bg.fail'), [{ label: t('diagOpen'), run: () => Diag.openAppSettings() }]) : ok(t('dm.bg.ok'));
  } },
  { id: 'autostart', icon: 'power', async run({ t, S }) {
    if (!S) return warn(t('diagNative'));
    if (!AUTOSTART_MAKERS.some(m => (S.manufacturer || '').includes(m))) return ok(t('dm.auto.na'));
    if (lsGet('rdAutoStart') === '1') return ok(t('dm.auto.ok'));
    return warn(t('dm.auto.ask'), [{ label: t('diagOpen'), run: () => Diag.openAutoStart(), keep: true }, { label: t('diagDone'), run: () => { lsSet('rdAutoStart', '1'); }, recheck: true }]);
  } },
  { id: 'battery', icon: 'battery', async run({ t, S }) {
    if (!S) return warn(t('diagNative'));
    return S.ignoringBattery ? ok(t('dm.bat.ok')) : bad(t('dm.bat.fail'), [{ label: t('diagOpen'), run: () => Diag.requestIgnoreBattery() }]);
  } },
  { id: 'location', icon: 'target', async run({ t, S, shared, lang }) {
    if (S && !S.locationEnabled) return bad(t('dm.loc.off'), [{ label: t('diagOpen'), run: () => Diag.openLocationSettings() }]);
    // no early "denied" here: getPos() below makes Android show the location permission question; only a real refusal fails
    try {
      const p = await getPos(), acc = Math.round(p.coords.accuracy);
      shared.pos = { lat: p.coords.latitude, lng: p.coords.longitude };
      if (acc > 100) return warn(t('dm.loc.weak') + ' ' + acc + ' m', S ? [{ label: t('diagOpen'), run: () => Diag.openLocationSettings() }] : undefined);
      const good = ok(t('dm.loc.ok') + ' ' + acc + ' m');
      return good;
    } catch (e) {
      return bad(e && e.code === 1 ? t('dm.loc.denied') : t('dm.loc.fail'), S ? [{ label: t('diagOpen'), run: () => Diag.openAppSettings() }] : undefined);
    }
  } },
  { id: 'token', icon: 'link', async run({ t, uid }) {
    if (!isNative) return warn(t('dm.token.web'));
    const r = await refreshPushToken(uid);
    if (r.ok) lsSet('rdTokenOk', String(Date.now()));
    return r.ok ? ok(t('dm.token.ok')) : bad(t('dm.token.fail'), r.reason === 'denied' ? [{ label: t('diagOpen'), run: () => Diag.openNotificationSettings() }] : undefined);
  } },
  { id: 'notif', icon: 'bell', async run({ t, S }) {
    if (!S) return warn(t('diagNative'));
    const open = [{ label: t('diagOpen'), run: () => Diag.openNotificationSettings() }];
    if (!S.notifEnabled) return bad(t('dm.notif.off'), open);
    if (S.channelImportance < 0) return bad(t('dm.notif.nochan'));
    if (S.channelImportance < 4) return bad(t('dm.notif.low'), open);
    try { await Diag.testNotification(); } catch (_) { return bad(t('dm.notif.off'), open); }
    return ok(t('dm.notif.ok'));
  } },
  { id: 'sound', icon: 'speaker', async run({ t, S }) {
    const fix = S ? [{ label: t('diagOpen'), run: () => Diag.openNotificationSettings() }, { label: t('diagOpen') + ' (sound)', run: () => Diag.openSoundSettings() }] : undefined;
    if (S && (S.ringerMode === 0 || S.notifVolume === 0)) return bad(t('dm.sound.silent'), fix);
    const heard = await playAndListen(3500);   // true = the app heard it itself, false = heard nothing, null = no microphone (asks the rider instead)
    if (heard) return ok(t('dm.sound.heard'));
    return { state: 'ask', msg: t(heard === null ? 'dm.sound.ask' : 'dm.sound.askagain') + (S && S.dnd ? ' ⚠ ' + t('dm.sound.dnd') : ''), fix, yes: ok(t('dm.sound.ok')), no: bad(t('dm.sound.fail'), fix) };
  } },
  { id: 'time', icon: 'clock', async run({ t, S }) {
    const fix = S ? [{ label: t('diagOpen'), run: () => Diag.openDateSettings() }] : undefined;
    try {
      // Read the HTTP Date header; diagnostics must not write directly to the riders collection.
      const response = await fetch(API_BASE + '/api/health?_=' + Date.now(), { cache: 'no-store' });
      if (!response.ok) return bad(t('dm.internet.fail'));
      const serverDate = response.headers.get('Date');
      if (!serverDate) return warn(t('dm.time.auto'), fix);
      const diff = Math.abs(Date.now() - Date.parse(serverDate));
      if (!Number.isFinite(diff) || diff > 120000) return bad(t('dm.time.bad'), fix);
      if (S && (!S.autoTime || !S.autoTimeZone)) return warn(t('dm.time.auto'), fix);
      return ok(t('dm.time.ok'));
    } catch (_) { return bad(t('dm.internet.fail')); }
  } },
  { id: 'live', icon: 'nav', async run({ t, uid, rider, shared }) {
    if (!shared.pos) { try { const p = await getPos(); shared.pos = { lat: p.coords.latitude, lng: p.coords.longitude }; } catch (_) { return bad(t('dm.live.nopos')); } }
    try {
      // Send GPS through the authenticated server API; never write rider presence directly from the client.
      await updateLocation({ latitude: shared.pos.lat, longitude: shared.pos.lng });
      return rider?.isOnline || rider?.online ? ok(t('dm.live.ok')) : warn(t('dm.live.offline'));
    } catch (e) { return bad(t('dm.live.fail') + ' (' + ((e && (e.code || e.message)) || 'error') + ')'); }
  } },
];

const KEEP_DESC = ['internet', 'background', 'battery', 'location', 'token', 'notif', 'sound'];   // after "Checked" these keep their explanation; the others show the result text
const PATHS = {
  signal: <path d="M4 20v-4M9 20v-8M14 20V8M19 20V4" />,
  refresh: <><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></>,
  power: <><path d="M12 3v9" /><path d="M6.3 6.8a8 8 0 1 0 11.4 0" /></>,
  battery: <><rect x="2" y="7" width="18" height="10" rx="2" /><path d="M22 11v2" /></>,
  target: <><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2.5" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" /><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></>,
  bell: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /></>,
  speaker: <><path d="M11 5 6 9H2v6h4l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  nav: <path d="M3 11l18-8-8 18-2-8z" />,
};
const Ico = ({ n }) => <svg viewBox="0 0 24 24" className="dgSvg" aria-hidden="true">{PATHS[n]}</svg>;

// phone-settings mock-ups for the "auto start" step (phones that close apps in the background)
function OemGuide({ t }) {
  const card = (cap, kind) => <div className="oemCard">
    <div className={'oemMock ' + kind}>
      <i className="oemTop" />
      <p className="oemRow"><b /><s className="tg" /></p>
      <p className="oemRow"><b /><s /></p>
      <p className="oemRow hl"><b /><s className="ck" /></p>
    </div>
    <small>{cap}</small>
  </div>;
  return <div className="oemGuide">{card(t('oem1'), 'a')}{card(t('oem2'), 'b')}</div>;
}

function Intro({ t }) {
  return <div className="dgIntro">
    <svg viewBox="0 0 220 170" className="dgArt" aria-hidden="true">
      <ellipse cx="112" cy="92" rx="92" ry="66" fill="#eef3fb" />
      <rect x="62" y="22" width="76" height="126" rx="12" fill="#fff" stroke="#c9d5e8" strokeWidth="3" />
      <rect x="72" y="40" width="56" height="16" rx="3" fill="#dbe8fb" /><rect x="72" y="62" width="56" height="16" rx="3" fill="#dbe8fb" /><rect x="72" y="84" width="56" height="16" rx="3" fill="#dbe8fb" />
      <circle cx="80" cy="48" r="4" fill="#ff7900" /><circle cx="80" cy="70" r="4" fill="#06234b" /><circle cx="80" cy="92" r="4" fill="#ff7900" />
      <circle cx="152" cy="108" r="26" fill="#3b6fb6" /><circle cx="152" cy="108" r="10" fill="#eef3fb" />
      <path d="M152 76v10M152 130v10M120 108h10M174 108h10M129 85l7 7M168 124l7 7M175 85l-7 7M136 124l-7 7" stroke="#3b6fb6" strokeWidth="7" strokeLinecap="round" />
      <path d="M150 30l18 18M168 30l-18 18" stroke="#ff7900" strokeWidth="6" strokeLinecap="round" />
    </svg>
    <h2>{t('diagIntroTitle')}</h2>
    <p>{t('diagIntroText')}</p>
  </div>;
}

export function Diagnostics({ uid, rider, onBack, onFinish }) {
  const { t, lang } = useLang();
  const [started, setStarted] = useState(false);
  const [res, setRes] = useState({});          // id -> { state, msg, fix, yes, no, dialog }
  const [busy, setBusy] = useState('');
  const [isOem, setIsOem] = useState(false);
  const shared = useRef({});

  const next = CHECKS.find(c => !res[c.id]);
  const problems = CHECKS.filter(c => res[c.id] && (res[c.id].state === 'fail' || res[c.id].state === 'warn'));
  const asking = CHECKS.find(c => res[c.id] && res[c.id].state === 'ask');
  const allOk = !next && !asking && CHECKS.every(c => res[c.id] && res[c.id].state === 'ok');

  useEffect(() => {
    if (!started) return;
    const id = (asking && asking.id) || (next && next.id);
    const el = id && document.getElementById('dg-' + id);
    if (el && el.scrollIntoView) setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
  }, [started, next && next.id, asking && asking.id, busy]);

  useEffect(() => {   // phones that need the auto-start step get the picture guide
    (async () => { if (Diag) { try { const S = await Diag.status(); setIsOem(AUTOSTART_MAKERS.some(m => (S.manufacturer || '').includes(m))); } catch (_) {} } })();
  }, []);

  async function runOne(c) {
    setBusy(c.id);
    let S = null;
    if (Diag) { try { S = await Diag.status(); } catch (_) { S = null; } }
    let r;
    try { r = await c.run({ t, uid, rider, S, lang, shared: shared.current }); } catch (_) { r = bad(t('dm.internet.fail')); }
    setRes(o => ({ ...o, [c.id]: r }));
    setBusy('');
  }
  const answer = (c, yes) => setRes(o => ({ ...o, [c.id]: yes ? o[c.id].yes : o[c.id].no }));

  async function main() {
    if (busy || asking) return;
    if (!started) { setStarted(true); return; }
    if (allOk) return onFinish ? onFinish() : onBack();
    if (next) return runOne(next);
    const c = problems[0];   // everything has an answer: re-check the items that need attention, one per tap
    if (c) { setRes(o => { const n = { ...o }; problems.forEach(p => delete n[p.id]); return n; }); runOne(c); }
  }
  async function act(c, a) {
    try { await a.run(); } catch (_) {}
    if (a.recheck) runOne(c);
  }

  if (!started) return <div className="diag dgPage">
    <Intro t={t} />
    <div className="dgBar"><button type="button" className="dgMain" onClick={main}>{t('diagRun')}</button></div>
  </div>;

  const label = busy ? t('diagChecking') : allOk ? t('diagFinish') : next ? t('b.' + next.id) : t('diagFixAll');
  const desc = c => c.id === 'token' ? t('lastSuccess') + ' ' + agoText(t, Number(lsGet('rdTokenOk')) || 0) : t('dd.' + c.id);

  return <div className="diag dgPage">
    <ul className="dgList">
      {CHECKS.map((c, idx) => {
        const r = res[c.id], running = busy === c.id;
        const state = running ? 'run' : r ? r.state : (next && next.id === c.id ? 'next' : 'idle');
        const showMsg = r && !(r.state === 'ask' && r.dialog);
        return <li key={c.id} id={'dg-' + c.id} className={'dgItem ' + state + (idx === CHECKS.length - 1 ? ' last' : '')}>
          <span className="dgDot">{running ? <i className="diagSpin" /> : <Ico n={c.icon} />}</span>
          <div className="dgBody">
            <b>{t('d.' + c.id)}</b>
            <small className={r && (r.state === 'fail' ? 'bad' : r.state === 'warn' ? 'warn' : '')}>{r && showMsg && (r.state !== 'ok' || !KEEP_DESC.includes(c.id)) ? r.msg : desc(c)}</small>
            {c.id === 'autostart' && isOem && (!r || r.state !== 'ok') && <OemGuide t={t} />}
            {r && r.state === 'ok' && <span className="dgChecked">✔ {t('diagChecked')}</span>}
            {r && r.state === 'ask' && !r.dialog && <div className="diagActs">
              <button type="button" className="diagBtn good" onClick={() => answer(c, true)}>{t('diagYes')}</button>
              <button type="button" className="diagBtn" onClick={() => answer(c, false)}>{t('diagNo')}</button>
              <button type="button" className="diagBtn" onClick={() => runOne(c)}>▶</button>
            </div>}
            {r && (r.state === 'fail' || r.state === 'warn') && <div className="diagActs">
              {(r.fix || []).map(a => <button key={a.label} type="button" className="diagBtn" onClick={() => act(c, a)}>{a.label}</button>)}
              <button type="button" className="diagBtn ghost" onClick={() => runOne(c)}>{t('diagRetry')}</button>
            </div>}
          </div>
        </li>;
      })}
    </ul>
    {allOk && <div className="diagOk">✅ {t('diagAllOk')}</div>}
    {!allOk && !next && !asking && problems.length > 0 && <div className="diagWarn">{t('diagIssues')}</div>}
    {!allOk && <button type="button" className="diagBack" onClick={onBack}>{t('diagBack')}</button>}
    <div className="dgBar"><button type="button" className={'dgMain' + (allOk ? ' done' : '')} disabled={!!busy || !!asking} onClick={main}>{label}</button></div>
    {asking && res[asking.id] && res[asking.id].dialog && <div className="dgModalBg">
      <div className="dgModal" role="dialog">
        <b>{t('locAsk')}</b>
        <p>{res[asking.id].msg}</p>
        <div><button type="button" onClick={() => answer(asking, false)}>{t('locCancel')}</button><button type="button" className="okb" onClick={() => answer(asking, true)}>{t('locOk')}</button></div>
      </div>
    </div>}
  </div>;
}
