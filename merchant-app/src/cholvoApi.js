import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { auth, IS_STAGING } from './firebase.js';

export const CHOLVO_API_BASE = (import.meta.env.VITE_API_BASE || (IS_STAGING ? import.meta.env.VITE_API_BASE_STAGING : import.meta.env.VITE_API_BASE_PRODUCTION) || (IS_STAGING
  ? 'https://dev-rider-management.cholvo.pages.dev'
  : 'https://cholvo.pages.dev')).replace(/\/$/, '');

export async function postMerchantApi(path, body, options = {}) {
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error('Authentication required.'), { code: 'UNAUTHENTICATED' });
  const token = await user.getIdToken();
  const url = CHOLVO_API_BASE + '/api' + path;
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  let status, data;
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.post({ url, headers, data: body });
    status = response.status; data = response.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (_) { data = {}; } }
  } else {
    const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    status = response.status; data = await response.json().catch(() => ({}));
  }
  if (status < 200 || status >= 300 || !data?.ok) {
    const error = new Error(data?.error?.message || data?.error?.code || 'API_REQUEST_FAILED');
    error.status = status; error.code = data?.error?.code || 'API_REQUEST_FAILED';
    throw error;
  }
  return data;
}

export async function getMerchantApi(path) {
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error('Authentication required.'), { code: 'UNAUTHENTICATED' });
  const token = await user.getIdToken();
  const url = CHOLVO_API_BASE + '/api' + path;
  const headers = { Authorization: 'Bearer ' + token };
  let status, data;
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.get({ url, headers });
    status = response.status; data = response.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (_) { data = {}; } }
  } else {
    const response = await fetch(url, { headers });
    status = response.status; data = await response.json().catch(() => ({}));
  }
  if (status < 200 || status >= 300) {
    const error = new Error(data?.error?.message || data?.error?.code || 'API_REQUEST_FAILED');
    error.status = status; error.code = data?.error?.code || 'API_REQUEST_FAILED';
    throw error;
  }
  return data;
}

export async function patchMerchantApi(path, body) {
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error('Authentication required.'), { code: 'UNAUTHENTICATED' });
  const token = await user.getIdToken();
  const url = CHOLVO_API_BASE + '/api' + path;
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  let status, data;
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.patch({ url, headers, data: body });
    status = response.status; data = response.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (_) { data = {}; } }
  } else {
    const response = await fetch(url, { method: 'PATCH', headers, body: JSON.stringify(body) });
    status = response.status; data = await response.json().catch(() => ({}));
  }
  if (status < 200 || status >= 300 || !data?.ok) {
    const error = new Error(data?.error?.message || data?.error?.code || 'API_REQUEST_FAILED');
    error.status = status; error.code = data?.error?.code || 'API_REQUEST_FAILED';
    throw error;
  }
  return data;
}
