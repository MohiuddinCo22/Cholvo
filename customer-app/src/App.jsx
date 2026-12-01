import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { auth, IS_STAGING } from './firebase.js';
import { useApp } from './store.jsx';
import { useBack } from './back.js';
import { Icon } from './ui.jsx';
import { isActiveOrder, useMyOrders } from './data.js';
import Home from './screens/Home.jsx';
import Browse from './screens/Browse.jsx';
import Store from './screens/Store.jsx';
import Cart from './screens/Cart.jsx';
import Addresses from './screens/Addresses.jsx';
import Anything from './screens/Anything.jsx';
import Parcel from './screens/Parcel.jsx';
import Orders from './screens/Orders.jsx';
import Track from './screens/Track.jsx';
import Done from './screens/Done.jsx';
import Profile from './screens/Profile.jsx';
import Auth from './screens/Auth.jsx';

function Splash() {
  return <div className="splash"><img src="/cholvo-app-icon.png" alt="Cholvo" width="112" height="112" /><b>CHOLVO</b><small>Order anything. Delivered.</small><i className="splashBar"><span /></i></div>;
}

function LanguagePick() {
  const { setLang } = useApp();
  return <div className="langPick">
    <img src="/cholvo-app-icon.png" alt="Cholvo" width="88" height="88" />
    <h1>আপনার ভাষা বেছে নিন</h1>
    <p>Choose your language</p>
    <button type="button" className="langCard" onClick={() => setLang('bn')}><b>বাংলা</b><small>Bangla</small><Icon n="next" size={20} /></button>
    <button type="button" className="langCard" onClick={() => setLang('en')}><b>English</b><small>ইংরেজি</small><Icon n="next" size={20} /></button>
  </div>;
}

export default function App() {
  const { user, langChosen, t, n, cartCount } = useApp();
  const { items } = useMyOrders();
  const [booted, setBooted] = useState(false);
  const [tab, setTab] = useState('home');
  const [stack, setStack] = useState([]);
  const [browse, setBrowse] = useState({ q: '', type: 'all', k: 0 });

  useEffect(() => { const id = setTimeout(() => setBooted(true), 1100); return () => clearTimeout(id); }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [tab, stack.length]);

  const go = useCallback((name, props = {}) => setStack(s => [...s, { name, props }]), []);
  const back = useCallback(() => setStack(s => s.slice(0, -1)), []);
  useBack(stack.length > 0, back);

  const nav = useMemo(() => ({
    go, back, setTab: x => { setStack([]); setTab(x); },
    reset: (x, screen) => { setTab(x); setStack(screen ? [screen] : []); },
    openBrowse: b => { setBrowse(o => ({ q: b.q || '', type: b.type || 'all', k: o.k + 1 })); setStack([]); setTab('browse'); },
    openStore: s => go('store', { store: s }),
    // asks for login first when the person is a guest, then runs fn
    requireAuth: fn => { if (auth.currentUser) { fn(); return; } go('auth', { onDone: () => { setStack(s => s.slice(0, -1)); setTimeout(fn, 60); } }); },
  }), [go, back]);

  if (!booted || user === undefined) return <Splash />;
  if (!langChosen) return <LanguagePick />;

  const top = stack[stack.length - 1];
  const activeCount = items.filter(isActiveOrder).length;
  let body;
  if (top) {
    const p = top.props || {};
    body = top.name === 'store' ? <Store key={p.store.id} nav={nav} store={p.store} />
      : top.name === 'cart' ? <Cart nav={nav} />
      : top.name === 'addresses' ? <Addresses nav={nav} />
      : top.name === 'anything' ? <Anything nav={nav} preset={p.preset} mode={p.mode} />
      : top.name === 'parcel' ? <Parcel nav={nav} ptype={p.ptype} />
      : top.name === 'track' ? <Track key={p.tn || 'new'} nav={nav} tn={p.tn} />
      : top.name === 'done' ? <Done nav={nav} kind={p.kind} tn={p.tn} />
      : top.name === 'auth' ? <Auth onDone={p.onDone} onClose={back} />
      : null;
  } else {
    body = tab === 'home' ? <Home nav={nav} />
      : tab === 'browse' ? <Browse key={browse.k} nav={nav} init={browse} />
      : tab === 'orders' ? <Orders nav={nav} />
      : <Profile nav={nav} />;
  }

  const Tab = ({ id, icon, label, badge }) => <button type="button" className={'tabBtn' + (tab === id ? ' on' : '')} onClick={() => nav.setTab(id)}><span className="tabIc"><Icon n={icon} size={22} />{badge > 0 && <i className="badge">{n(badge)}</i>}</span><small>{label}</small></button>;

  return <div className="app">
    {IS_STAGING && <div className="stg">STAGING — test data only</div>}
    {body}
    {!top && <nav className="tabs" aria-label="Main">
      <Tab id="home" icon="home" label={t('home')} />
      <Tab id="browse" icon="compass" label={t('browse')} />
      <button type="button" className="tabFab" onClick={() => go('anything')} aria-label={t('request')}><span><Icon n="spark" size={26} /></span><small>{t('request')}</small></button>
      <Tab id="orders" icon="receipt" label={t('orders')} badge={activeCount} />
      <Tab id="profile" icon="user" label={t('profile')} />
    </nav>}
  </div>;
}
