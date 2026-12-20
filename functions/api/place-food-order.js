// Cloudflare Pages Function: POST /api/place-food-order
// body: { idToken, restaurantId, items: [{ id, qty }], address: { text, lat?, lng? }, note?, expectedTotal? }
//
// The Customer App calls THIS instead of writing foodOrders itself. The server:
//   1. proves who the customer is (their own login token must be able to read customers/{uid})
//   2. reads the restaurant and every menu item from Firestore and takes the PRICES FROM THERE (never from the phone)
//   3. reads config/pricing (admin settings) and works out: delivery fee, platform fee, VAT, customer total,
//      and the merchant's commission / VAT / payout  (rules: _lib/pricing.js)
//   4. limits how many un-answered orders one customer can have open
//   5. writes foodOrders/{id} with the service account (firestore.rules do not let phones create foodOrders)
// Secrets: FIREBASE_SA_LIVE / FIREBASE_SA_TEST (as create-rider.js). No Geoapify call any more: the food delivery fee is not by distance.
import { accessToken, isTestHost, loadSa } from '../_lib/google.js';
import { customerFood, merchantFood, normalizePricing } from '../_lib/pricing.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });
const fail = (code, status, extra) => json({ ok: false, code, ...(extra || {}) }, status);

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_LINES = 40, MAX_QTY = 50, MAX_OPEN = 3;
const str = f => (f && f.stringValue) || '';
const num = f => (f ? Number(f.integerValue !== undefined ? f.integerValue : f.doubleValue) : NaN);
const plain = fields => { const o = {}; for (const k of Object.keys(fields || {})) { const v = num(fields[k]); if (Number.isFinite(v)) o[k] = v; } return o; };

// Firestore REST value encoding
const S = v => ({ stringValue: String(v) });
const N = v => (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v });

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function onRequestPost({ request, env }) {
  try {
    const test = isTestHost(new URL(request.url).hostname);
    const loaded = loadSa(env, test);
    if (loaded.code) return fail(loaded.code, 503);
    const project = loaded.sa.project_id;

    let b;
    try { b = await request.json(); } catch (_) { return fail('bad_request', 400); }
    const idToken = String((b && b.idToken) || '');
    const rid = String((b && b.restaurantId) || '');
    const lines = Array.isArray(b && b.items) ? b.items : [];
    const addr = (b && b.address) || {};
    const addrText = String(addr.text || '').trim().slice(0, 300);
    const note = String((b && b.note) || '').trim().slice(0, 200);
    if (!idToken || !ID.test(rid) || !addrText) return fail('bad_request', 400);
    if (!lines.length || lines.length > MAX_LINES) return fail('bad_items', 400);

    const want = new Map();   // merge duplicate ids, validate qty
    for (const l of lines) {
      const id = String((l && l.id) || ''), qty = Number(l && l.qty);
      if (!ID.test(id) || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return fail('bad_items', 400);
      want.set(id, (want.get(id) || 0) + qty);
    }
    const hasGps = Number.isFinite(+addr.lat) && Number.isFinite(+addr.lng)
      && +addr.lat >= -90 && +addr.lat <= 90 && +addr.lng >= -180 && +addr.lng <= 180;

    const fs = 'https://firestore.googleapis.com/v1/projects/' + project + '/databases/(default)/documents';

    // 1. who is this? (Firestore itself checks the token; the rules only let a customer read their own document)
    const uid = uidFromToken(idToken, project);
    if (!uid) return fail('not_logged_in', 401);
    const cr = await fetch(fs + '/customers/' + uid, { headers: { Authorization: 'Bearer ' + idToken } });
    if (!cr.ok) return fail('not_logged_in', 401);
    const cf = (await cr.json()).fields || {};
    const customerName = str(cf.name), customerPhone = str(cf.phone);
    if (!customerName || !/^01[0-9]{9}$/.test(customerPhone)) return fail('no_profile', 403);

    const token = await accessToken(loaded.sa);
    const H = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };

    // 2. restaurant + menu items (prices come from here)
    const rr = await fetch(fs + '/restaurants/' + rid, { headers: H });
    if (!rr.ok) return fail('restaurant_not_found', 404);
    const rf = (await rr.json()).fields || {};
    if (!rf.active || rf.active.booleanValue !== true) return fail('restaurant_closed', 409);
    if (rf.open && rf.open.booleanValue === false) return fail('restaurant_closed', 409);
    const restaurantName = str(rf.name), pickup = str(rf.address);

    const ids = [...want.keys()];
    const docs = await Promise.all(ids.map(id => fetch(fs + '/restaurants/' + rid + '/menu/' + id, { headers: H })));
    const items = [];
    let food = 0;
    for (let i = 0; i < ids.length; i++) {
      if (!docs[i].ok) return fail('item_unavailable', 409, { id: ids[i] });
      const f = (await docs[i].json()).fields || {};
      const price = num(f.price), qty = want.get(ids[i]);
      if (!f.available || f.available.booleanValue !== true || !(price > 0)) return fail('item_unavailable', 409, { id: ids[i] });
      food += price * qty;
      items.push({ mapValue: { fields: { name: S(str(f.name).slice(0, 80)), price: N(price), qty: N(qty) } } });
    }
    food = Math.round(food * 100) / 100;

    // 3. money: admin settings (config/pricing) + the rules in _lib/pricing.js
    const pr = await fetch(fs + '/config/pricing', { headers: H });
    const pricing = normalizePricing(pr.ok ? plain((await pr.json()).fields) : {});
    const cust = customerFood(food, pricing), mer = merchantFood(food, pricing);
    // the phone shows a total; if the menu or the settings changed since, tell the app so the customer sees the new amount
    const exp = Number(b.expectedTotal);
    if (Number.isFinite(exp) && Math.abs(exp - cust.customerTotal) > 0.001) return fail('price_changed', 409, { customerTotal: cust.customerTotal });

    // 4. anti-spam: at most MAX_OPEN orders still waiting for the restaurant
    const q = await fetch(fs + ':runQuery', { method: 'POST', headers: H, body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: 'foodOrders' }],
      where: { compositeFilter: { op: 'AND', filters: [
        { fieldFilter: { field: { fieldPath: 'customerUid' }, op: 'EQUAL', value: S(uid) } },
        { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: S('placed') } },
      ] } },
      limit: MAX_OPEN,
    } }) });
    if (!q.ok) throw new Error('open orders');
    const open = (await q.json()).filter(x => x.document).length;
    if (open >= MAX_OPEN) return fail('too_many_open', 429);

    // 5. write the order (customer figures + merchant figures, all calculated here)
    const fields = {
      customerUid: S(uid), customerName: S(customerName.slice(0, 120)), customerPhone: S(customerPhone),
      address: S(addrText), restaurantId: S(rid), restaurantName: S(restaurantName.slice(0, 120)),
      pickup: S(pickup.slice(0, 300)), merchantUid: S(rid),
      items: { arrayValue: { values: items } },
      foodTotal: N(cust.foodTotal), deliveryFee: N(cust.deliveryFee), platformFee: N(cust.platformFee), vat: N(cust.vat),
      customerTotal: N(cust.customerTotal),                       // = the cash the rider collects (COD)
      commission: N(mer.commission), merchantPlatformFee: N(mer.platformFee), merchantVat: N(mer.vat), merchantPayout: N(mer.payout),
      status: S('placed'), createdAt: { timestampValue: new Date().toISOString() },
    };
    if (hasGps) { fields.lat = N(+addr.lat); fields.lng = N(+addr.lng); }
    if (note) fields.note = S(note);
    const w = await fetch(fs + '/foodOrders', { method: 'POST', headers: H, body: JSON.stringify({ fields }) });
    if (!w.ok) throw new Error('write');
    const id = ((await w.json()).name || '').split('/').pop();
    return json({ ok: true, id, ...cust });
  } catch (_) {
    return fail('server_error', 502); // never include secrets or raw errors
  }
}

// The uid inside the token. Not trusted on its own: step 1 only succeeds if Firestore accepts the token for exactly this uid.
function uidFromToken(idToken, project) {
  try {
    const part = idToken.split('.')[1];
    const p = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    const uid = p.user_id || p.sub;
    if (!uid || p.aud !== project || !/^[A-Za-z0-9]{10,64}$/.test(uid)) return null;
    return uid;
  } catch (_) { return null; }
}
