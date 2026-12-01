import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { auth, db, IS_STAGING } from './firebase.js';
import { LANGS, setLang, useLang } from './i18n.js';
import { APP_VERSION, PRIVACY_URL } from './config.js';
import { isMine, logout, stageOf, startOfToday, tk, toMs } from './util.js';
import { getMyRiderProfile, listAssignments, setAvailability } from './riderApi.js';
import { shouldResumeRiderRegistration } from './registrationRecovery.js';
import { usePush } from './push.js';
import { Detail, History, OrderCard } from './orders.jsx';
import { Deliveries, useGps } from './deliveries.jsx';
import { Wallet, useWallet } from './wallet.jsx';
import AuthFlow from './auth.jsx';
import Splash from './Splash.jsx';
import OrderPopup, { OFFER_SECONDS } from './OrderPopup.jsx';
import { Diagnostics } from './diagnostics.jsx';
import './strings.js';
import './strings2.js';

// ---- full-screen message (pending / rejected / blocked ...) ---------------------------
function Gate({ title, body }) {
  const { t } = useLang();
  return <main className="loginScreen"><div className="login">
    <img className="loginLogo" src="/cholvo-logo.jpg" alt="Cholvo" />
    <h1>{title}</h1><p className="sub">{body}</p>
    <button type="button" onClick={logout}>{t('logout')}</button>
  </div></main>;
}

// ---- Status tab ------------------------------------------------------------------------
function Status({ rider, orders, setOpen, alertMsg, loadErr, toggle, busy }) {
  const { t } = useLang();
  const online = !!rider.isOnline;
  const active = orders.filter(isMine);
  const sod = startOfToday();
  const doneToday = orders.filter(o => o.status === 'Delivered' && toMs(o.updatedAt) >= sod);
  const codToday = doneToday.reduce((a, o) => a + (Number(o.cod) || 0), 0);
  const earnToday = doneToday.reduce((a, o) => a + (Number(o.riderFee) || 0), 0);
  return <>
    <section className="welcome"><div><small>{t('hello')},</small><h1>{rider.name}</h1><p>{online ? t('youAreOnline') : t('youAreOffline')}</p></div>
      <button type="button" className={'onoff ' + (online ? 'on' : 'off')} disabled={busy} onClick={toggle}>{online ? t('online') : t('offline')}</button></section>
    {alertMsg && <div className="success">🔔 {alertMsg}</div>}
    {loadErr && <div className="err">{t('loadFail')} ({loadErr})</div>}
    <section className="statsGrid two">
      <div className="statCard total"><b>{active.length}</b><small>{t('activeDeliveries')}</small></div>
      <div className="statCard delivered"><b>{doneToday.length}</b><small>{t('todayCompleted')}</small></div>
      <div className="statCard pending"><b>{tk(earnToday)}</b><small>{t('todayEarnings')}</small></div>
      <div className="statCard returned"><b>{tk(codToday)}</b><small>{t('todayCod')}</small></div>
    </section>
    {active.length === 0
      ? <div className="emptyState"><span>🏍️</span><b>{online ? t('waiting') : t('noActive')}</b>{!online && <small>{t('goOnline')}</small>}</div>
      : active.map(o => <OrderCard key={o.id} o={o} onOpen={() => setOpen(o.id)} />)}
  </>;
}

// ---- profile / settings / help ----------------------------------------------------------
function Avatar({ rider, size }) {
  const s = size || 64;
  return rider.photo
    ? <img className="avatarImg" style={{ width: s, height: s }} src={rider.photo} alt="" />
    : <div className="avatar" style={{ width: s, height: s }}>{(rider.name || '?').slice(0, 1).toUpperCase()}</div>;
}

function Profile({ rider }) {
  const { t } = useLang();
  return <>
    <div className="pageHeading"><h1>{t('myProfile')}</h1></div>
    <section className="profileCard"><Avatar rider={rider} size={84} /><h2>{rider.name}</h2><p>{rider.phone}</p></section>
    <section className="profileMenu">
      <div><span>🆔</span><b>{t('riderId')}</b><small>{rider.riderCode || '—'}</small></div>
      <div><span>🏍️</span><b>{t('vehicle')}</b><small>{[rider.vehicleType, rider.vehicleNumber].filter(Boolean).join(' · ') || '—'}</small></div>
      <div><span>📍</span><b>{t('zoneLabel')}</b><small>{[rider.zone, rider.city].filter(Boolean).join(' · ') || '—'}</small></div>
      <div><span>✅</span><b>{t('status')}</b><small>{rider.approvalStatus}</small></div>
    </section>
  </>;
}

function Help({ cfg, rider }) {
  const { t } = useLang();
  const digits = s => String(s || '').replace(/[^0-9]/g, '');
  return <>
    <div className="pageHeading"><h1>{t('helpCenter')}</h1></div>
    <div className="rowBtns" style={{ flexDirection: 'column' }}>
      {cfg.supportPhone ? <a className="linkAct" href={'tel:' + cfg.supportPhone}>📞 {t('callSupport')}</a> : null}
      {cfg.supportWhatsapp ? <a className="linkAct" href={'https://wa.me/' + digits(cfg.supportWhatsapp)} target="_blank" rel="noreferrer">💬 {t('whatsappSupport')}</a> : null}
      {cfg.supportWhatsapp ? <a className="linkAct" href={'https://wa.me/' + digits(cfg.supportWhatsapp) + '?text=' + encodeURIComponent('Rider app problem — ' + rider.name + ' (' + rider.phone + ')')} target="_blank" rel="noreferrer">🛠 {t('reportProblem')}</a> : null}
      {!cfg.supportPhone && !cfg.supportWhatsapp ? <p className="sub">{t('supportNone')}</p> : null}
    </div>
  </>;
}

function Settings({ go }) {
  const { t, lang } = useLang();
  return <>
    <div className="pageHeading"><h1>{t('settings')}</h1></div>
    <button type="button" className="diagEntry" onClick={() => go('diagnostics')}><span>🩺</span><div><b>{t('diagnostics')}</b><small>{t('diagSub').split('.')[0]}.</small></div><i>›</i></button>
    <div className="sectionTitle"><h2>{t('language')}</h2></div>
    <div className="chips">{LANGS.map(l => <button key={l.code} type="button" className={'chip' + (lang === l.code ? ' on' : '')} onClick={() => setLang(l.code)}>{l.name}</button>)}</div>
  </>;
}

// ---- side menu -----------------------------------------------------------------------------
function Drawer({ open, onClose, rider, go }) {
  const { t } = useLang();
  const Item = ({ icon, label, to, href, soon }) => {
    const inner = <><span>{icon}</span><b>{label}</b>{soon ? <i>{t('soon')}</i> : null}</>;
    if (href) return <a className="dItem" href={href} target="_blank" rel="noreferrer">{inner}</a>;
    return <button type="button" className={'dItem' + (soon ? ' soon' : '')} disabled={!!soon} onClick={() => { go(to); onClose(); }}>{inner}</button>;
  };
  return <>
    <div className={'scrim' + (open ? ' show' : '')} onClick={onClose} />
    <aside className={'drawer' + (open ? ' open' : '')} aria-hidden={!open}>
      <div className="dHead">
        <Avatar rider={rider} size={64} />
        <div><b>{rider.name}</b><small>ID: {rider.riderCode || '—'}</small><small>★ {rider.rating ? Number(rider.rating).toFixed(1) : '—'}</small></div>
      </div>
      <button type="button" className="dProfile" onClick={() => { go('profile'); onClose(); }}>{t('myProfile')}</button>
      <nav className="dList">
        <Item icon="🧾" label={t('history')} to="history" />
        <Item icon="❓" label={t('helpCenter')} to="help" />
        <Item icon="🛡️" label={t('privacyPolicy')} href={PRIVACY_URL} />
        <Item icon="⚙️" label={t('settings')} to="settings" />
        <div className="dSep" />
        {[['📅', 'mLeave'], ['✉️', 'mInbox'], ['📈', 'mPerf'], ['🎓', 'mTutorials'], ['🏆', 'mBoard']].map(([i, k]) => <Item key={k} icon={i} label={t(k)} soon />)}
      </nav>
      <button type="button" className="primary wide dLogout" onClick={logout}>{t('logout')}</button>
      <small className="dVer">{t('version')}: {APP_VERSION}</small>
    </aside>
  </>;
}

// ---- signed-in shell ---------------------------------------------------------------------------
const TITLES = { status: 'tabStatus', deliveries: 'tabDeliveries', wallet: 'myWallet', profile: 'myProfile', history: 'history', help: 'helpCenter', settings: 'settings', diagnostics: 'diagnostics' };

function Shell({ user }) {
  const { t } = useLang();
  const [rider, setRider] = useState(undefined);   // undefined = loading, null = no rider document
  const [orders, setOrders] = useState([]);
  const [historyOrders, setHistoryOrders] = useState([]);
  const [cfg, setCfg] = useState({});
  const [view, setView] = useState('status'), [openId, setOpenId] = useState(''), [menu, setMenu] = useState(false);
  const [alertMsg, setAlertMsg] = useState(''), [loadErr, setLoadErr] = useState(''), [busy, setBusy] = useState(false);

  useEffect(() => onSnapshot(doc(db, 'riders', user.uid), s => setRider(s.exists() ? { id: s.id, ...s.data() } : null), () => setRider(null)), [user.uid]);
  useEffect(() => onSnapshot(doc(db, 'config', 'riderSystem'), s => setCfg(s.exists() ? s.data() : {}), () => {}), []);

  const approved = !!rider && rider.approvalStatus === 'APPROVED' && rider.active !== false;
  const online = !!(rider && rider.isOnline);
  const { pos, gpsErr } = useGps(approved ? user.uid : '', online);
  const wallet = useWallet(approved ? user.uid : '');
  usePush(approved ? user.uid : '');   // saves this phone's push token so Cholvo can alert it

  useEffect(() => {
    if (!approved) { setOrders([]); return undefined; }
    let alive = true;
    const KEY = 'rdSeen:' + user.uid;
    const refresh = async () => {
      try {
        const result = await listAssignments();
        if (!alive) return;
        const list = (result.assignments || []).map(item => item.order).filter(Boolean);
        setOrders(list); setLoadErr('');
        let known = [];
        try { known = JSON.parse(localStorage.getItem(KEY)) || []; } catch (_) { known = []; }
        const ids = list.filter(isMine).map(o => o.id);
        if (ids.some(id => !known.includes(id))) { setAlertMsg(t('newDelivery')); setTimeout(() => setAlertMsg(''), 12000); }
        try { localStorage.setItem(KEY, JSON.stringify(Array.from(new Set([...known, ...ids])).slice(-200))); } catch (_) {}
      } catch (e) { if (alive) setLoadErr(e?.code || e?.message || 'error'); }
    };
    refresh();
    const timer = setInterval(refresh, 12000);
    return () => { alive = false; clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approved, user.uid]);

  // Read-only legacy history remains on Firestore until a dedicated rider-history API is added.
  useEffect(() => {
    if (!approved) { setHistoryOrders([]); return undefined; }
    const q = query(collection(db, 'orders'), where('riderId', '==', user.uid), orderBy('createdAt', 'desc'), limit(100));
    return onSnapshot(q, s => setHistoryOrders(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => setHistoryOrders([]));
  }, [approved, user.uid]);

  // ---- new-order popup: an order the admin just assigned, not accepted / declined yet, within its 60 seconds ----
  const startRef = useRef({}), answeredRef = useRef(new Set());
  const [offerId, setOfferId] = useState('');
  useEffect(() => {
    if (!approved) return;
    const startOf = o => {
      if (!startRef.current[o.id]) {
        const a = toMs(o.riderAssignedAt), n = Date.now();
        startRef.current[o.id] = a && Math.abs(n - a) < 600000 ? a : n;   // if the phone clock is far off, count from when this phone first saw the order
      }
      return startRef.current[o.id];
    };
    const live = o => isMine(o) && stageOf(o) === 'ASSIGNED' && !answeredRef.current.has(o.id) && Date.now() - startOf(o) < OFFER_SECONDS * 1000;
    setOfferId(cur => (cur && orders.some(o => o.id === cur && live(o))) ? cur : ((orders.find(live) || {}).id || ''));
  }, [orders, approved]);
  const offer = offerId ? orders.find(o => o.id === offerId) : null;
  function answered(o, kind) {
    answeredRef.current.add(o.id); setOfferId('');
    if (kind === 'accept') { setOrders(cur => cur.map(item => item.id === o.id ? { ...item, riderStage: 'ACCEPTED' } : item)); setOpenId(o.id); }
    if (kind === 'timeout') { setAlertMsg(t('autoDeclined')); setTimeout(() => setAlertMsg(''), 12000); }
  }
  const popup = offer ? <OrderPopup key={offer.id} o={offer} uid={user.uid} cfg={cfg} startedAt={startRef.current[offer.id] || Date.now()} onAnswered={answered} /> : null;

  async function toggle() {
    setBusy(true);
    try { await setAvailability(!online); } catch (e) { setLoadErr(e?.code || e?.message || 'error'); }
    setBusy(false);
  }

  if (rider === undefined) return <p className="mid">…</p>;
  if (rider === null) return <Gate title={t('notRider')} body="" />;
  if (rider.approvalStatus === 'BLOCKED') return <Gate title={t('blockedTitle')} body={t('blockedBody')} />;
  if (rider.approvalStatus === 'REJECTED') return <Gate title={t('rejectedTitle')} body={t('rejectedBody')} />;
  if (rider.approvalStatus !== 'APPROVED') return <Gate title={t('pendingTitle')} body={t('pendingBody2')} />;
  if (rider.active === false) return <Gate title={t('inactiveTitle')} body={t('inactiveBody')} />;

  const open = orders.find(o => o.id === openId);
  if (open) return <>{popup}<Detail o={open} uid={user.uid} fee={Number(cfg.perDelivery) || 0} onBack={() => setOpenId('')} /></>;

  const main = ['status', 'deliveries', 'wallet'].includes(view);
  const tab = (id, icon, label) => <button type="button" className={view === id ? 'active' : ''} onClick={() => setView(id)}><span>{icon}</span><small>{label}</small></button>;

  return <div className="appShell">
    <header className="appBar">
      <button type="button" className="burger" aria-label={t('menu')} onClick={() => setMenu(true)}>☰</button>
      <h1>{view === 'status' ? (online ? t('online') : t('offline')) : t(TITLES[view] || 'tabStatus')}</h1>
      {!main ? <button type="button" className="burger" aria-label={t('back')} onClick={() => setView('status')}>✕</button> : <span className="burger ghost" />}
    </header>
    <main className={'mainContent' + (view === 'deliveries' ? ' flush' : '')}>
      {view === 'status' && <Status rider={rider} orders={orders} setOpen={setOpenId} alertMsg={alertMsg} loadErr={loadErr} toggle={toggle} busy={busy} />}
      {view === 'deliveries' && <><Deliveries rider={rider} orders={orders} pos={pos} gpsErr={gpsErr} setOpen={setOpenId} toggle={toggle} busy={busy} />
        {alertMsg && <div className="success" style={{ margin: 12 }}>🔔 {alertMsg}</div>}</>}
      {view === 'wallet' && <Wallet rider={rider} uid={user.uid} w={wallet} setView={setView} />}
      {view === 'history' && <History orders={historyOrders} />}
      {view === 'profile' && <Profile rider={rider} />}
      {view === 'help' && <Help cfg={cfg} rider={rider} />}
      {view === 'settings' && <Settings go={setView} />}
      {view === 'diagnostics' && <Diagnostics uid={user.uid} rider={rider} onBack={() => setView('settings')} onFinish={() => setView('status')} />}
    </main>
    <nav className="bottomNav">
      {tab('status', '◔', t('tabStatus'))}
      {tab('deliveries', '🛵', t('tabDeliveries'))}
      {tab('wallet', '👛', t('tabWallet'))}
    </nav>
    {popup}
    <Drawer open={menu} onClose={() => setMenu(false)} rider={rider} go={setView} />
    {IS_STAGING && <div className="stg">{t('stagingBanner')}</div>}
  </div>;
}

export default function App() {
  const [user, setUser] = useState(undefined);
  const [splash, setSplash] = useState(true);
  const [hold, setHold] = useState(false);
  const [resumeRegistration, setResumeRegistration] = useState(false);
  const holdRef = useRef(false);
  const updateHold = value => { holdRef.current = value; setHold(value); };

  useEffect(() => {
    let alive = true;
    const unsubscribe = onAuthStateChanged(auth, async nextUser => {
      setUser(nextUser);
      if (!nextUser) {
        setResumeRegistration(false);
        updateHold(false);
        return;
      }

      // Registration itself already owns the recovery flow. Do not race its in-flight
      // create-profile/KYC requests when Firebase announces the newly created user.
      if (holdRef.current) return;

      let shouldResume = false;
      try {
        const result = await getMyRiderProfile();
        shouldResume = shouldResumeRiderRegistration(result?.rider);
      } catch (error) {
        // A signed-in account without a rider profile is an interrupted registration.
        shouldResume = error?.status === 404;
      }
      if (!alive || auth.currentUser?.uid !== nextUser.uid) return;
      setResumeRegistration(shouldResume);
      updateHold(shouldResume);
    });
    return () => { alive = false; unsubscribe(); };
  }, []);

  const splashEl = splash ? <Splash onDone={() => setSplash(false)} /> : null;
  if (user === undefined) return <>{splashEl}<p className="mid">…</p></>;
  const showAuth = !user || hold;
  return <>
    {splashEl}
    {showAuth ? <AuthFlow hold={updateHold} initialScreen={resumeRegistration ? 'register' : 'login'} /> : <Shell user={user} />}
    {showAuth && IS_STAGING && <div className="stg low">STAGING</div>}
  </>;
}
