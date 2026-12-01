import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { API_BASE, CITY } from './config.js';
import { auth } from './firebase.js';

// Adds the city when the person did not type it (same rule as the website calculator).
export const place = v => {
  let a = String(v || '').trim();
  if (!/chattogram|chittagong|ctg/i.test(a)) a += ', ' + CITY;
  return a + ', Bangladesh';
};

// Road distance in km from the Cholvo website function. The function sends no CORS headers, so inside the phone app
// the request goes through Capacitor's native HTTP client (not the WebView), which is not limited by CORS.
export async function routeKm(origin, destination) {
  const params = { origin: place(origin), destination: place(destination) };
  const url = API_BASE + '/api/route?' + new URLSearchParams(params);
  let status = 0, data = {};
  if (Capacitor.isNativePlatform()) {
    const r = await CapacitorHttp.get({ url });
    status = r.status; data = r.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (_) { data = {}; } }
  } else {
    const r = await fetch(url);
    status = r.status; data = await r.json().catch(() => ({}));
  }
  if (status >= 400 || !data || typeof data.distanceKm !== 'number') throw new Error((data && data.error) || 'route');
  return data.distanceKm;
}


// Authenticated CHOLVO API request. The server, not the client, decides order ownership.
export async function postCholvoApi(path, body, idempotencyKey) {
  const user = auth.currentUser;
  if (!user) throw new Error('UNAUTHENTICATED');
  if (!idempotencyKey || typeof idempotencyKey !== 'string') throw new Error('IDEMPOTENCY_REQUIRED');
  const token = await user.getIdToken();
  const url = API_BASE + '/api' + path;
  const headers = {
    'Authorization': 'Bearer ' + token,
    'Content-Type': 'application/json',
    'Idempotency-Key': idempotencyKey,
  };
  let status, data;
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.post({ url, headers, data: body });
    status = response.status;
    data = response.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (_) { data = {}; } }
  } else {
    const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    status = response.status;
    data = await response.json().catch(() => ({}));
  }
  if (status < 200 || status >= 300 || !data?.ok) {
    const error = new Error(data?.error?.message || data?.error?.code || 'API_REQUEST_FAILED');
    error.status = status;
    error.code = data?.error?.code || 'API_REQUEST_FAILED';
    throw error;
  }
  return data;
}


// Authenticated read request for owner-scoped Phase 11 APIs.
export async function getCholvoApi(path) {
  const user = auth.currentUser;
  if (!user) throw new Error('UNAUTHENTICATED');
  const token = await user.getIdToken();
  const url = API_BASE + '/api' + path;
  const headers = { Authorization: 'Bearer ' + token };
  let status, data;
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.get({ url, headers });
    status = response.status; data = response.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (_) { data = {}; } }
  } else {
    const response = await fetch(url, { method: 'GET', headers });
    status = response.status; data = await response.json().catch(() => ({}));
  }
  if (status < 200 || status >= 300) {
    const error = new Error(data?.error?.message || data?.error?.code || 'API_REQUEST_FAILED');
    error.status = status; error.code = data?.error?.code || 'API_REQUEST_FAILED';
    throw error;
  }
  return data;
}
