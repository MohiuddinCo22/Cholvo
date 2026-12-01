import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { auth, db, IS_STAGING } from './firebase.js';
import Home from './Home.jsx';
import { useLang } from './i18n.js';
import Register from './Register.jsx';
import ForgotPassword from './ForgotPassword.jsx';
import BookingForm from './BookingForm.jsx';
import OrderCard from './OrderCard.jsx';
import Menu from './Menu.jsx';
import FoodOrders from './FoodOrders.jsx';
import BranchPickupSettings from './BranchPickupSettings.jsx';
import { ding } from './alert.js';
import { useBack } from './back.js';
import { AuthShell, CountUp, Empty, Field, Icon, Sheet, Skeleton, Spinner, category } from './ui.jsx';

const phoneToEmail = (p) => p.replace(/\s+/g, '') + '@cholvo.app';
function errMsg(e) {
  const c = e?.code || '';
  if (c === 'blocked') return 'এই account ব্লক করা আছে। সাপোর্টে যোগাযোগ করুন।';
  if (c === 'notapproved') return 'এই account এর merchant অনুমোদন নেই।';
  if (c === 'auth/too-many-requests') return 'অনেকবার চেষ্টা হয়েছে। একটু পরে আবার চেষ্টা করুন।';
  if (['auth/wrong-password', 'auth/invalid-credential', 'auth/user-not-found', 'auth/invalid-email'].includes(c)) return 'ফোন নম্বর বা পাসওয়ার্ড ভুল।';
  return 'কাজটি সম্পন্ন করা যায়নি (' + (c || 'unknown') + ')';
}

const Stg = () => IS_STAGING ? <div className="stg">STAGING — শুধু টেস্ট ডেটা</div> : null;

function Splash() {
  return <div className="splash"><div className="splashLogo"><img src="/cholvo-logo.jpg" alt="Cholvo" /></div><b>CHOLVO</b><small>Merchant Partner</small><i className="splashBar"><span /></i></div>;
}

function Login({ onError, error, onRegister, onForgot }) {
  const [phone, setPhone] = useState(''), [pw, setPw] = useState(''), [busy, setBusy] = useState(false), [show, setShow] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true); onError('');
    try {
      const c = await signInWithEmailAndPassword(auth, phoneToEmail(phone), pw);
      const m = await getDoc(doc(db, 'merchants', c.user.uid));
      if (!m.exists()) throw { code: 'notapproved' };
      if (m.data().blocked) throw { code: 'blocked' };
    } catch (err) { await signOut(auth).catch(() => {}); onError(errMsg(err)); }
    setBusy(false);
  }
  return <AuthShell title="Merchant Login" sub="আপনার ব্যবসার delivery পরিচালনা করুন">
    <form onSubmit={submit} className="authForm">
      <Field label="মোবাইল নম্বর" icon="phone"><input type="tel" inputMode="numeric" autoComplete="username" placeholder="01XXXXXXXXX" value={phone} onChange={e => setPhone(e.target.value)} required /></Field>
      <Field label="পাসওয়ার্ড" icon="lock">
        <input type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="আপনার পাসওয়ার্ড লিখুন" value={pw} onChange={e => setPw(e.target.value)} required />
        <button type="button" className="eye" onClick={() => setShow(!show)} aria-label={show ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখান'}><Icon n={show ? 'eyeOff' : 'eye'} size={20} /></button>
      </Field>
      {error && <div className="err" role="alert"><Icon n="alert" size={16} />{error}</div>}
      <button className="btnPrimary" disabled={busy}>{busy ? <><Spinner />অপেক্ষা করুন…</> : <>Login করুন<Icon n="next" size={18} /></>}</button>
      <button type="button" className="linkBtn" onClick={onForgot}>পাসওয়ার্ড ভুলে গেছেন?</button>
    </form>
    <div className="authAlt"><span>নতুন Merchant?</span><button type="button" className="btnSoft" onClick={onRegister}>এখানে Register করুন</button></div>
  </AuthShell>;
}

const FILTERS = [['all', 'সব'], ['active', 'In Progress'], ['scheduled', 'Scheduled'], ['delivered', 'Delivered'], ['returned', 'Returned'], ['cancelled', 'Cancelled']];

function Dashboard({ user }) {
  const [orders, setOrders] = useState(null), [merchant, setMerchant] = useState({}), [err, setErr] = useState(''), [tab, setTab] = useState('home'),
    [booking, setBooking] = useState(0), [menuOpen, setMenuOpen] = useState(false), [done, setDone] = useState(''), [track, setTrack] = useState(''), [notifs, setNotifs] = useState([]),
    [foodOpen, setFoodOpen] = useState(false), [sheet, setSheet] = useState(''), { lang, setLang, t } = useLang(), [foodNew, setFoodNew] = useState(0), [filter, setFilter] = useState('all'), [copied, setCopied] = useState(false), [outSheet, setOutSheet] = useState(false), [fresh, setFresh] = useState(0),
    [seen, setSeen] = useState(() => { try { return Number(localStorage.getItem('cvSeen')) || 0; } catch (_) { return 0; } });

  useEffect(() => {
    getDoc(doc(db, 'merchants', user.uid)).then(s => setMerchant(s.exists() ? s.data() : {}));
    const q = query(collection(db, 'orders'), where('merchantUid', '==', user.uid), orderBy('createdAt', 'desc'));
    const un2 = onSnapshot(query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(30)), s => setNotifs(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => {});
    const un1 = onSnapshot(q, s => { setOrders(s.docs.map(d => ({ id: d.id, ...d.data() }))); setErr(''); }, e => setErr('অর্ডার লোড হয়নি (' + (e.code || 'error') + ')'));
    // customer orders from the Cholvo Customer App: count the ones waiting for this store, and ring when a new one arrives
    let first = true;
    const un3 = onSnapshot(query(collection(db, 'foodOrders'), where('merchantUid', '==', user.uid)), s => {
      setFoodNew(s.docs.filter(d => d.data().status === 'placed').length);
      if (!first && s.docChanges().some(c => c.type === 'added' && c.doc.data().status === 'placed' && !c.doc.metadata.hasPendingWrites)) ding();
      first = false;
    }, () => {});
    return () => { un1(); un2(); un3(); };
  }, [user.uid]);

  useBack(tab !== 'home', () => setTab('home')); // Back from Orders/Track/Profile/Notifications returns to Home

  const stats = useMemo(() => {
    const a = orders || [];
    const c = k => a.filter(o => category(o) === k).length;
    const sod = new Date(); sod.setHours(0, 0, 0, 0);
    const today = a.filter(o => (o.createdAt?.toMillis?.() || 0) >= sod.getTime()).length;
    return { today, total: a.length, returned: c('returned'), cancelled: c('cancelled'), delivered: c('delivered'), pending: c('active') };
  }, [orders]);

  const shownOrders = useMemo(() => {
    const a = orders || [];
    if (filter === 'all') return a;
    if (filter === 'scheduled') return a.filter(o => o.later && category(o) === 'active');
    return a.filter(o => category(o) === filter);
  }, [orders, filter]);

  const found = useMemo(() => {
    const t = track.trim().toLowerCase();
    return t ? (orders || []).filter(o => String(o.tn || '').toLowerCase().includes(t)) : [];
  }, [orders, track]);

  const merchantName = merchant.businessName || merchant.name || 'Merchant';
  const isFood = merchant.businessType !== 'Shop';
  const ms = n => n.createdAt && n.createdAt.toMillis ? n.createdAt.toMillis() : 0;
  const unread = notifs.some(n => ms(n) > seen);
  const openNotif = () => {
    const m = Math.max(0, ...notifs.map(ms));
    setFresh(seen);
    try { localStorage.setItem('cvSeen', String(m)); } catch (_) {}
    setSeen(m); setTab('notif');
  };
  const go = (k, arg) => {
    if (k === 'orders') goOrders('all');
    else if (k === 'schedule') goOrders('scheduled');
    else if (k === 'store') setTab('profile');
    else if (k === 'food') setFoodOpen(true);
    else if (k === 'track') { setTrack(arg || ''); setTab('tracking'); }
    else if (k === 'bookPhoto' || k === 'bookVoice') startBooking(3);
    else if (k === 'bookManual') startBooking(1);
    else setSheet(k); // addMoney | support | more
  };
  const goOrders = f => { setFilter(f); setTab('orders'); };
  const startBooking = (at = 1) => { setDone(''); setBooking(at); };
  const copyTn = async () => { try { await navigator.clipboard.writeText(done); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch (_) {} };

  if (booking) return <BookingForm user={user} merchant={merchant} startAt={booking} onCancel={() => setBooking(0)} onDone={tn => { setBooking(0); setTab('orders'); setFilter('all'); setDone(tn); }} />;

  if (foodOpen) return <FoodOrders user={user} merchant={merchant} onBack={() => setFoodOpen(false)} />;

  if (menuOpen) return <Menu user={user} merchant={merchant} onBack={() => setMenuOpen(false)} />;
  if (branchGpsOpen) return <BranchPickupSettings merchantId={user.uid} onBack={() => setBranchGpsOpen(false)} />;

  const SuccessBanner = () => done ? <div className="success"><span className="okRing"><Icon n="check" size={20} sw={3} /></span><div><b>অর্ডার সফলভাবে বুক হয়েছে</b><small>Tracking: <strong>{done}</strong></small></div><button type="button" className="copyBtn" onClick={copyTn} aria-label="Tracking number copy করুন"><Icon n={copied ? 'check' : 'copy'} size={16} />{copied ? 'Copied' : 'Copy'}</button></div> : null;
  const OrderSkeletons = () => <><Skeleton h={168} /><Skeleton h={168} /></>;
  const nav = [['home', t('nav.home'), 'home'], ['orders', t('nav.orders'), 'list'], null, ['tracking', t('nav.track'), 'locate'], ['profile', t('nav.profile'), 'user']];

  return <div className="appShell">
    <header className="topHeader">
      <button type="button" className="brandBlock" onClick={() => setTab('home')}><img src="/cholvo-logo.jpg" alt="Cholvo logo" /><div><b>CHOLVO</b><small>Merchant Partner</small></div></button>
      <div className="headActions">
        <button className="roundBtn" onClick={openNotif} aria-label="Notifications"><Icon n="bell" />{unread && <i className="dot" />}</button>
        <button className="roundBtn navy" onClick={() => setTab('profile')} aria-label="Profile"><Icon n="user" /></button>
      </div>
    </header>

    <main className="mainContent" key={tab}>
      {tab === 'home' && <Home t={t} merchantName={merchantName} isFood={isFood} orders={orders} todayCount={stats.today} wallet={merchant.walletBalance} foodNew={foodNew} err={err} success={SuccessBanner()} go={go} />}

      {tab === 'orders' && <>
        <div className="pageHeading"><h1>আমার অর্ডার</h1><p>আপনার সব delivery booking একসাথে</p></div>
        <button className="btnPrimary" onClick={() => startBooking(1)}><Icon n="plus" size={20} />নতুন ডেলিভারি বুক করুন</button>
        {SuccessBanner()}
        <div className="filters" role="tablist">{FILTERS.map(([k, l]) => <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>)}</div>
        {err && <div className="err"><Icon n="alert" size={16} />{err}</div>}
        {orders === null ? OrderSkeletons() : orders.length === 0
          ? <Empty title="এখনো কোনো অর্ডার নেই" text="আপনার প্রথম delivery booking শুরু করুন।" />
          : shownOrders.length === 0 ? <Empty icon="search" title="এই ধরনের কোনো অর্ডার নেই" action={<button className="btnSoft" onClick={() => setFilter('all')}>সব অর্ডার দেখুন</button>} />
          : shownOrders.map(o => <OrderCard key={o.id} o={o} />)}
      </>}

      {tab === 'tracking' && <>
        <div className="pageHeading"><h1>Track Order</h1><p>Tracking number দিয়ে অর্ডার খুঁজুন</p></div>
        <div className="trackSearch"><Icon n="search" size={20} /><input placeholder="যেমন: CHV-ABC123" value={track} onChange={e => setTrack(e.target.value)} autoCapitalize="characters" />{track && <button type="button" className="eye" onClick={() => setTrack('')} aria-label="মুছুন"><Icon n="x" size={18} /></button>}</div>
        {!track.trim() ? <Empty icon="locate" title="আপনার tracking number লিখুন" text="Booking এর পর পাওয়া CHV-XXXXXX নম্বরটি দিন।" />
          : found.length ? found.map(o => <OrderCard key={o.id} o={o} defaultOpen />) : <Empty icon="search" title="অর্ডার পাওয়া যায়নি" text="এই tracking number-এর অর্ডার পাওয়া যায়নি।" />}
      </>}

      {tab === 'notif' && <>
        <div className="pageHeading"><h1>নোটিফিকেশন</h1><p>Cholvo-র পাঠানো বার্তা</p></div>
        {notifs.length === 0 ? <Empty icon="bell" title="এখনো কোনো নোটিফিকেশন নেই" text="Cholvo কোনো বার্তা পাঠালে এখানে দেখা যাবে।" />
          : notifs.map(n => <article className={'notif' + (ms(n) > fresh ? ' fresh' : '')} key={n.id}><span className="notifIc"><Icon n="bell" size={20} /></span><div><b>{n.title}</b><p>{n.body}</p><small>{n.createdAt && n.createdAt.toDate ? n.createdAt.toDate().toLocaleString('bn-BD') : ''}</small></div></article>)}
      </>}

      {tab === 'profile' && <>
        <div className="pageHeading"><h1>My Profile</h1><p>আপনার merchant account</p></div>
        <section className="profileHero"><div className="avatar">{merchantName.slice(0, 1).toUpperCase()}</div><h2>{merchantName}</h2><p>{merchant.businessPhone || merchant.phone || user.email}</p><span className="activePill"><i />Active Merchant</span></section>
        <section className="menu">
          <div><span className="menuIc"><Icon n="store" /></span><div><small>Business Name</small><b>{merchantName}</b></div></div>
          <div><span className="menuIc"><Icon n="phone" /></span><div><small>Contact</small><b>{merchant.businessPhone || merchant.phone || 'Not added'}</b></div></div>
          <div><span className="menuIc"><Icon n="tag" /></span><div><small>Business Type</small><b>{merchant.businessType || 'Not added'}</b></div></div>
          <div><span className="menuIc"><Icon n="mail" /></span><div><small>Login Email</small><b>{user.email}</b></div></div>
        </section>
        <button type="button" className="menuCta" onClick={() => setBranchGpsOpen(true)} style={{ marginTop: 12 }}>
          <span className="mcIc"><Icon n="pin" size={24} /></span>
          <div><b>Branch Pickup GPS সেট করুন</b><small>প্রতিটি শাখার সঠিক Pickup অবস্থান দিন</small></div>
          <Icon n="right" size={18} />
        </button>
        <button type="button" className="menuCta" onClick={() => setMenuOpen(true)}>
        <span className="mcIc"><Icon n="utensils" size={24} /></span>
        <div><b>{isFood ? 'আপনার মেনু সাজান' : 'আপনার প্রোডাক্ট যোগ করুন'}</b><small>ছবি ও দাম দিয়ে আইটেম যোগ করুন — কাস্টমার অ্যাপে দেখা যাবে</small></div>
        <Icon n="right" size={18} />
        </button>
        <button className="logoutBtn" onClick={() => setOutSheet(true)}><Icon n="logout" size={20} />Log out</button>
      </>}
    </main>

    <nav className="bottomNav" aria-label="Main">
      {nav.map((it, i) => it === null
        ? <button key="fab" className="navBook" onClick={() => startBooking(1)} aria-label="নতুন ডেলিভারি বুক"><span><Icon n="box" size={28} sw={2} /></span><small>{t('nav.book')}</small></button>
        : <button key={it[0]} className={tab === it[0] ? 'active' : ''} onClick={() => setTab(it[0])}><Icon n={it[2]} size={22} /><small>{it[1]}</small></button>)}
    </nav>

    <Sheet open={outSheet} onClose={() => setOutSheet(false)}>
      <span className="sheetIcon"><Icon n="logout" size={26} /></span>
      <h3>Log out করবেন?</h3>
      <p>আবার ঢুকতে ফোন নম্বর ও পাসওয়ার্ড লাগবে।</p>
      <button type="button" className="btnDanger" onClick={() => signOut(auth)}>হ্যাঁ, Log out</button>
      <button type="button" className="btnGhost" onClick={() => setOutSheet(false)}>না, থাকুন</button>
    </Sheet>
    <Sheet open={sheet === 'addMoney'} onClose={() => setSheet('')}>
      <span className="sheetIcon"><Icon n="wallet" size={26} /></span>
      <h3>{t('add.title')}</h3><p>{t('add.text')}</p>
      <button type="button" className="btnPrimary" onClick={() => setSheet('')}>{t('close')}</button>
    </Sheet>
    <Sheet open={sheet === 'support'} onClose={() => setSheet('')}>
      <span className="sheetIcon"><Icon n="headset" size={26} /></span>
      <h3>{t('sup.title')}</h3><p>{t('sup.text')}</p>
      <button type="button" className="btnPrimary" onClick={() => setSheet('')}>{t('close')}</button>
    </Sheet>
    <Sheet open={sheet === 'more'} onClose={() => setSheet('')}>
      <h3>{t('more.title')}</h3>
      <div className="moreList">
        <button type="button" onClick={() => { setSheet(''); setMenuOpen(true); }}><Icon n="utensils" size={20} />{t(isFood ? 'more.menu' : 'more.product')}</button>
        <button type="button" onClick={() => { setSheet(''); openNotif(); }}><Icon n="bell" size={20} />{t('more.notif')}{unread && <i className="dot" />}</button>
        <button type="button" onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}><Icon n="info" size={20} />{t('more.lang')}<em>{lang === 'bn' ? 'বাংলা → English' : 'English → বাংলা'}</em></button>
        <button type="button" className="danger" onClick={() => { setSheet(''); setOutSheet(true); }}><Icon n="logout" size={20} />{t('more.logout')}</button>
      </div>
    </Sheet>
    <Stg />
  </div>;
}

export default function App() {
  const [user, setUser] = useState(undefined), [error, setError] = useState(''), [reg, setReg] = useState(false), [fp, setFp] = useState(false), [splash, setSplash] = useState(true);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  useEffect(() => { const t = setTimeout(() => setSplash(false), 1300); return () => clearTimeout(t); }, []);
  useBack(!user && (reg || fp), () => { setReg(false); setFp(false); }); // Register / Forgot password -> Login
  if (user === undefined || splash) return <Splash />;
  if (user) return <Dashboard user={user} />;
  return <>
    {reg ? <Register onBack={() => setReg(false)} /> : fp ? <ForgotPassword onBack={() => setFp(false)} /> : <Login onError={setError} error={error} onRegister={() => setReg(true)} onForgot={() => { setError(''); setFp(true); }} />}
    <Stg />
  </>;
}
