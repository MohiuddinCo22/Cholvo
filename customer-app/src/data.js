import { createContext, createElement, useContext, useEffect, useMemo, useState } from 'react';
import { collection, doc, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { db } from './firebase.js';
import { getCholvoApi } from './api.js';
import { useApp } from './store.jsx';
import { toMs } from './util.js';

// ---------- stores (restaurants + shops published from the Merchant App) ----------
let storeCache = { at: 0, list: null };
export async function loadStores(force = false) {
  if (!force && storeCache.list && Date.now() - storeCache.at < 60000) return storeCache.list;
  const s = await getDocs(query(collection(db, 'restaurants'), where('active', '==', true)));
  const list = s.docs.map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.open !== false) - (a.open !== false) || String(a.name).localeCompare(String(b.name)));
  storeCache = { at: Date.now(), list };
  return list;
}
export function useStores() {
  const [state, set] = useState({ list: storeCache.list, err: false, loading: !storeCache.list });
  const load = force => {
    set(s => ({ ...s, loading: !s.list, err: false }));
    loadStores(force).then(list => set({ list, err: false, loading: false })).catch(() => set(s => ({ ...s, err: true, loading: false })));
  };
  useEffect(() => { load(false); }, []);
  return { ...state, reload: () => load(true) };
}

// Only items the merchant switched ON are readable by customers (firestore.rules), so the query must filter on `available`.
export function useMenu(rid) {
  const [state, set] = useState({ items: null, err: false });
  useEffect(() => {
    let live = true;
    set({ items: null, err: false });
    getDocs(query(collection(db, 'restaurants/' + rid + '/menu'), where('available', '==', true)))
      .then(s => { if (live) set({ items: s.docs.map(d => ({ id: d.id, ...d.data() })), err: false }); })
      .catch(() => { if (live) set({ items: [], err: true }); });
    return () => { live = false; };
  }, [rid]);
  return state;
}

// ---------- my orders ----------
// Food orders live in foodOrders (customerUid == me). Parcels and "order anything" are remembered on the phone (by tracking number).
// Tracking status is loaded from the authenticated Phase 11 API; legacy tracking documents are not read by the client.
export const FINAL = s => /^(Delivered|Cancelled|Returned)/i.test(s || '');

const apiTimeMs = value => {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.seconds === 'number') return value.seconds * 1000;
  if (typeof value._seconds === 'number') return value._seconds * 1000;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

// Owner-scoped tracking is fetched through Phase 11; no public tracking/{tn} listener.
export function useTracking(tns) {
  const { user } = useApp();
  const [map, setMap] = useState({});
  const key = tns.join('|');
  useEffect(() => {
    let live = true;
    if (!tns.length || !user) return () => { live = false; };
    const refresh = async () => {
      await Promise.all(tns.map(async tn => {
        try {
          const result = await getCholvoApi('/orders/' + encodeURIComponent(tn) + '/tracking');
          if (!live) return;
          const times = {};
          for (const [stage, at] of Object.entries(result.times || {})) times[stage] = { toMillis: () => apiTimeMs(at) };
          setMap(m => ({ ...m, [tn]: { status: result.status || 'Unknown', times, updatedAt: apiTimeMs(result.updatedAt), deliveries: result.deliveries || [] } }));
        } catch (error) {
          if (!live) return;
          if (error.status === 404) setMap(m => ({ ...m, [tn]: { status: 'Unknown' } }));
          // Preserve the last known state on transient network/auth errors.
        }
      }));
    };
    refresh();
    const timer = setInterval(refresh, 20000);
    return () => { live = false; clearInterval(timer); };
  }, [key, user && user.uid]); // eslint-disable-line react-hooks/exhaustive-deps
  return map;
}

function useOrdersLive() {
  const { user, hist } = useApp();
  const [food, setFood] = useState(null);
  useEffect(() => {
    if (!user) { setFood([]); return undefined; }
    let live = true;
    setFood(null);
    const refresh = async () => {
      try {
        const result = await getCholvoApi('/legacy/food-orders');
        if (live) setFood(Array.isArray(result.foodOrders) ? result.foodOrders : []);
      } catch (_) {
        if (live) setFood(current => current === null ? [] : current);
      }
    };
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => { live = false; clearInterval(timer); };
  }, [user && user.uid]);

  const tns = useMemo(() => {
    const set = new Set();
    (hist || []).forEach(h => h.tn && set.add(h.tn));
    (food || []).forEach(o => o.tn && set.add(o.tn));
    return [...set].slice(0, 25);
  }, [hist, food]);
  const tracks = useTracking(tns);

  const items = useMemo(() => {
    const out = [];
    (food || []).forEach(o => out.push({
      key: 'f' + o.id, kind: 'food', id: o.id, tn: o.tn || '', at: toMs(o.createdAt) || Date.now(),
      title: o.restaurantName || 'Food', total: (o.foodTotal || 0) + (o.deliveryFee || 0), lines: o.items || [],
      foodStatus: o.status, track: o.tn ? tracks[o.tn] : null, raw: o,
    }));
    (hist || []).forEach(h => out.push({ key: 'h' + h.tn, kind: h.kind, tn: h.tn, at: h.at, title: h.title, total: h.total || 0, lines: [], track: tracks[h.tn] || null, raw: h }));
    return out.sort((a, b) => b.at - a.at);
  }, [food, hist, tracks]);

  return { items, loading: food === null && !!user, tracks };
}

// One shared listener for the whole app (Home strip, Orders tab, badge, Track).
const OrdersCtx = createContext({ items: [], loading: false, tracks: {} });
export function OrdersProvider({ children }) {
  const v = useOrdersLive();
  return createElement(OrdersCtx.Provider, { value: v }, children);
}
export const useMyOrders = () => useContext(OrdersCtx);

// "active" = still on its way to the customer
export function isActiveOrder(o) {
  if (o.kind === 'food' && !o.tn) return ['placed', 'accepted', 'ready'].includes(o.foodStatus);
  const s = o.track && o.track.status;
  if (!s) return o.kind === 'food' ? !['rejected', 'cancelled'].includes(o.foodStatus) : true;
  return !FINAL(s);
}

// Support numbers set by Cholvo admin in config/riderSystem (readable by any signed-in user).
export function useSupport() {
  const { user } = useApp();
  const [cfg, setCfg] = useState({});
  useEffect(() => {
    if (!user) { setCfg({}); return undefined; }
    return onSnapshot(doc(db, 'config', 'riderSystem'), s => setCfg(s.exists() ? s.data() : {}), () => {});
  }, [user]);
  return { phone: cfg.supportPhone || '', whatsapp: cfg.supportWhatsapp || '' };
}
