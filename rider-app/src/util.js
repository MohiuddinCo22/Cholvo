import { signOut } from 'firebase/auth';
import { auth } from './firebase.js';
import { decideAssignment, updatePushToken } from './riderApi.js';
import { API_BASE } from './config.js';
export const phoneToEmail = p => String(p).replace(/\s+/g, '') + '@rider.cholvo.app';
export const PHONE_RE = /^01[0-9]{9}$/;
export const ACTIVE = ['Order Received', 'Picked Up', 'On the Way', 'Dropped Off'];
export const NEXT = { ASSIGNED: 'ACCEPTED', ACCEPTED: 'GOING_TO_PICKUP', GOING_TO_PICKUP: 'ARRIVED_PICKUP', ARRIVED_PICKUP: 'PICKED_UP', PICKED_UP: 'GOING_TO_CUSTOMER', GOING_TO_CUSTOMER: 'DELIVERED' };
// stage -> public status (same five values the Merchant App and the tracking page already know)
export const STATUS_OF = { PICKED_UP: 'Picked Up', GOING_TO_CUSTOMER: 'On the Way', DELIVERED: 'Delivered' };
const CITY = ', Chattogram, Bangladesh';

export const tk = n => '৳' + (Number(n) || 0);
export const stageOf = o => o.riderStage || 'ASSIGNED';
export const toMs = ts => (ts && ts.toMillis ? ts.toMillis() : 0);
export const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const isFood = o => o.type === 'food';
export const typeLabel = (o, t) => (o.type === 'order' ? t('orderAnything') : o.type === 'food' ? t('food') : t('parcel'));
// the order documents of the website, Merchant App and food orders use slightly different field names
export const pickupName = o => o.vendor || o.from || o.restaurantName || '—';
export const pickupAddr = o => o.pickup || o.from || '';
export const dropName = o => o.customerName || o.name || '—';
export const dropAddr = o => o.drop || o.addr || o.address || '';
export const dropPhone = o => o.customerPhone || o.phone || '';
export const mapsUrl = addr => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(addr + CITY);

export function beep() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext, c = new AC(), o = c.createOscillator(), g = c.createGain();
    o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = 0.2; o.start();
    setTimeout(() => { o.stop(); c.close && c.close(); }, 450);
  } catch (_) {}
  try { navigator.vibrate && navigator.vibrate([300, 150, 300]); } catch (_) {}
}

// POST to the server functions. Resolves to { ok, code, ... }; rejects only when the network is down.
export async function api(path, body) {
  const r = await fetch(API_BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { ok: false, ...j, status: r.status };
}

// an order that counts as "mine, to do": still running and not rejected by this rider
export const isMine = o => ACTIVE.includes(o.status) && o.riderStage !== 'REJECTED';

// Log out. The phone's push token is removed first, so a phone that is logged out stops getting new-order alerts.
export async function logout() {
  try { if (auth.currentUser) await updatePushToken(null); } catch (_) {}
  try { await signOut(auth); } catch (_) {}
}

// Accept or decline a newly assigned order (same writes the order screen uses; Firestore rules allow ASSIGNED -> ACCEPTED / REJECTED).
export async function respondOrder(o, uid, accept) {
  if (!o?.deliveryId) throw new Error('DELIVERY_ID_MISSING');
  await decideAssignment(o.deliveryId, accept ? 'accept' : 'reject', accept ? undefined : 'Rider declined assignment');
}

// what the rider earns / the delivery charge shown in the new-order popup (first value that exists)
export const chargeOf = (o, cfg) => {
  const v = [o.deliveryCharge, o.deliveryFee, o.charge, cfg && cfg.perDelivery].find(x => x !== undefined && x !== null && x !== '' && !isNaN(Number(x)));
  return v === undefined ? null : Number(v);
};
