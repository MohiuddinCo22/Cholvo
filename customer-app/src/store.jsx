import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db } from './firebase.js';
import { ls } from './util.js';
import { STR } from './strings.js';
import { setExitMessage } from './back.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const BN = '০১২৩৪৫৬৭৮৯';
const uid8 = () => Math.random().toString(36).slice(2, 10);

export function AppProvider({ children }) {
  // ---------- language ----------
  const [lang, setLangState] = useState(() => ls.get('cvLang', 'bn'));
  const [langChosen, setLangChosen] = useState(() => !!ls.get('cvLangSet', false));
  const setLang = l => { setLangState(l); ls.set('cvLang', l); ls.set('cvLangSet', true); setLangChosen(true); };
  const t = useCallback((k, v) => {
    let s = (STR[lang] && STR[lang][k]) || STR.en[k] || k;
    if (v) Object.keys(v).forEach(x => { s = s.split('{' + x + '}').join(v[x]); });
    return s;
  }, [lang]);
  const n = useCallback(x => (lang === 'bn' ? String(x).replace(/[0-9]/g, d => BN[d]) : String(x)), [lang]);
  useEffect(() => { document.documentElement.lang = lang; setExitMessage(t('exitHint')); }, [lang, t]);

  // ---------- toast ----------
  const [toastMsg, setToastMsg] = useState('');
  const tt = useRef(0);
  const toast = useCallback(m => { setToastMsg(m); clearTimeout(tt.current); tt.current = setTimeout(() => setToastMsg(''), 2400); }, []);

  // ---------- auth + customer profile (customers/{uid}) ----------
  const [user, setUser] = useState(undefined);      // undefined = still checking, null = guest
  const [profile, setProfile] = useState(null);
  const loadProfile = useCallback(async u => {
    if (!u) { setProfile(null); return null; }
    for (let i = 0; i < 3; i++) {                    // a brand-new sign-up writes its profile a moment after the login appears
      try {
        const s = await getDoc(doc(db, 'customers', u.uid));
        if (s.exists()) { setProfile(s.data()); return s.data(); }
      } catch (_) {}
      await new Promise(r => setTimeout(r, 700));
    }
    setProfile(null); return null;
  }, []);
  useEffect(() => onAuthStateChanged(auth, u => { setUser(u || null); loadProfile(u); }), [loadProfile]);
  const refreshProfile = () => loadProfile(auth.currentUser);
  const logout = async () => { await signOut(auth).catch(() => {}); setCart(emptyCart); toast(t('loggedOut')); };

  // ---------- addresses ----------
  const [guestAddrs, setGuestAddrs] = useState(() => ls.get('cvAddrs', []));
  const addresses = user && profile ? (profile.addresses || (profile.address ? [{ id: 'main', label: 'Home', text: profile.address }] : [])) : guestAddrs;
  const [selId, setSelId] = useState(() => ls.get('cvAddrSel', ''));
  const selAddr = addresses.find(a => a.id === selId) || addresses[0] || null;
  const selectAddress = id => { setSelId(id); ls.set('cvAddrSel', id); };
  async function writeAddresses(list) {
    if (user && profile) {
      const first = list[0];
      await updateDoc(doc(db, 'customers', user.uid), { addresses: list, address: first ? first.text.slice(0, 300) : '', updatedAt: serverTimestamp() });
      setProfile(p => ({ ...p, addresses: list, address: first ? first.text : '' }));
    } else { setGuestAddrs(list); ls.set('cvAddrs', list); }
  }
  async function saveAddress(a) {
    const clean = { id: a.id || uid8(), label: a.label || 'Other', text: String(a.text || '').trim().slice(0, 230), ...(a.lat != null ? { lat: +a.lat, lng: +a.lng } : {}), ...(a.note ? { note: String(a.note).slice(0, 80) } : {}) };
    const list = addresses.some(x => x.id === clean.id) ? addresses.map(x => (x.id === clean.id ? clean : x)) : [...addresses, clean].slice(0, 8);
    await writeAddresses(list); selectAddress(clean.id); return clean;
  }
  async function removeAddress(id) { await writeAddresses(addresses.filter(a => a.id !== id)); }

  // ---------- GPS (one shot) ----------
  const [pos, setPos] = useState(null);
  const locate = useCallback(() => new Promise((ok, bad) => {
    if (!navigator.geolocation) return bad(new Error('unsupported'));
    navigator.geolocation.getCurrentPosition(
      p => { const v = { lat: p.coords.latitude, lng: p.coords.longitude }; setPos(v); ok(v); },
      e => bad(e), { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }), []);

  // ---------- food cart (one restaurant at a time) ----------
  const emptyCart = { rid: '', rname: '', raddr: '', items: {} };
  const [cart, setCart] = useState(() => ls.get('cvCart', emptyCart));
  useEffect(() => { ls.set('cvCart', cart); }, [cart]);
  const cartLines = Object.values(cart.items);
  const cartCount = cartLines.reduce((s, i) => s + i.qty, 0);
  const cartTotal = cartLines.reduce((s, i) => s + i.qty * i.price, 0);
  const cartAdd = (rest, item, d = 1) => setCart(c => {
    const base = c.rid === rest.id ? c : { rid: rest.id, rname: rest.name, raddr: rest.address || '', items: {} };
    const cur = base.items[item.id] ? base.items[item.id].qty : 0, q = Math.max(0, cur + d), items = { ...base.items };
    if (q === 0) delete items[item.id]; else items[item.id] = { id: item.id, name: item.name, price: item.price, qty: q };
    return { ...base, items };
  });
  const cartClear = () => setCart(emptyCart);

  // ---------- local order history for parcels / "order anything" (they are not tied to the customer account in Firestore) ----------
  const histKey = 'cvHist_' + (user ? user.uid : 'guest');
  const [hist, setHist] = useState([]);
  useEffect(() => { setHist(ls.get(histKey, [])); }, [histKey]);
  const addHist = h => setHist(cur => { const next = [h, ...cur.filter(x => x.tn !== h.tn)].slice(0, 60); ls.set(histKey, next); return next; });

  const v = {
    lang, setLang, langChosen, t, n, toast,
    user, profile, refreshProfile, logout,
    addresses, selAddr, selectAddress, saveAddress, removeAddress,
    pos, locate,
    cart, cartLines, cartCount, cartTotal, cartAdd, cartClear,
    hist, addHist,
  };
  return <Ctx.Provider value={v}>{children}{toastMsg ? <div className="toast" role="status">{toastMsg}</div> : null}</Ctx.Provider>;
}
