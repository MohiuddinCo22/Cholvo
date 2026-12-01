// ---------- small helpers shared by every screen ----------
export const phoneOk = p => /^01[0-9]{9}$/.test(p);
// Same login convention as the website and Merchant App: phone number -> e-mail style id.
export const toEmail = p => String(p).replace(/\s+/g, '') + '@cholvo.app';

export const newTN = () => {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let r = '';
  crypto.getRandomValues(new Uint8Array(6)).forEach(n => { r += c[n % c.length]; });
  return 'CHV-' + r;
};
export const tnOk = s => /^CHV-[A-HJ-NP-Z2-9]{6}$/.test(String(s || '').trim().toUpperCase());

// Same price table as the website calculator: up to 1 km 80 | 2 km 100 | 3 km 120 | 5 km 140 | then +10 per extra km.
export function deliveryCharge(km) {
  if (!Number.isFinite(km) || km <= 0) return 0;
  if (km <= 1) return 80;
  if (km <= 2) return 100;
  if (km <= 3) return 120;
  if (km <= 5) return 140;
  return 140 + Math.ceil(km - 5) * 10;
}
export const codCharge = cod => Math.round(Math.max(0, +cod || 0)) / 100; // 1 % of the COD amount

export const money = n => { const v = Math.round((+n || 0) * 100) / 100; return Number.isInteger(v) ? String(v) : v.toFixed(2); };

// localStorage that never throws (private mode, quota ...)
export const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
  del(k) { try { localStorage.removeItem(k); } catch (_) {} },
};

export const toMs = ts => (ts && ts.toMillis ? ts.toMillis() : typeof ts === 'number' ? ts : typeof ts === 'string' ? (Date.parse(ts) || 0) : ts && typeof ts.seconds === 'number' ? ts.seconds * 1000 : 0);

// Straight-line distance in km (used only to sort stores by "near you").
export function haversine(a, b) {
  if (!a || !b) return null;
  const R = 6371, r = x => x * Math.PI / 180;
  const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
