import { auth, storage } from './firebase.js';
import { ref, uploadBytes } from 'firebase/storage';
import { API_BASE } from './config.js';

async function request(path, { method = 'GET', body } = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error('AUTH_REQUIRED');
  const token = await user.getIdToken();
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.ok === false) {
    const error = new Error(payload?.error?.message || payload?.message || `API request failed (${response.status})`);
    error.status = response.status;
    error.code = payload?.error?.code || payload?.code || 'API_ERROR';
    throw error;
  }
  return payload;
}

export const listAssignments = () => request('/api/riders/me/assignments');
export const getMyWallet = () => request('/api/riders/me/wallet');
export const listMyWalletTransactions = (limit = 50) => {
  const safeLimit = Number.isInteger(limit) ? Math.min(100, Math.max(1, limit)) : 50;
  return request(`/api/riders/me/wallet/transactions?limit=${safeLimit}`);
};
export const setAvailability = online => request('/api/riders/me/status', { method: 'PATCH', body: { online } });
export const updateLocation = position => request('/api/riders/me/location', {
  method: 'PUT',
  body: {
    latitude: position.latitude,
    longitude: position.longitude,
    ...(Number.isFinite(position.accuracyMeters) ? { accuracyMeters: position.accuracyMeters } : {}),
    ...(Number.isFinite(position.heading) && position.heading >= 0 ? { heading: position.heading } : {}),
    ...(Number.isFinite(position.speedKph) && position.speedKph >= 0 ? { speedKph: position.speedKph } : {})
  }
});
export const decideAssignment = (deliveryId, decision, reason) => request(`/api/deliveries/${encodeURIComponent(deliveryId)}/decision`, {
  method: 'POST', body: { decision, ...(reason ? { reason } : {}) }
});
export const reportStage = (deliveryId, stage) => request(`/api/deliveries/${encodeURIComponent(deliveryId)}/stage`, { method: 'POST', body: { stage } });
export const confirmPickup = deliveryId => request(`/api/deliveries/${encodeURIComponent(deliveryId)}/pickup`, { method: 'POST', body: {} });
export const completeDelivery = (deliveryId, recipientName) => request(`/api/deliveries/${encodeURIComponent(deliveryId)}/complete`, { method: 'POST', body: { recipientName } });

export const updatePushToken = token => request('/api/riders/me/push-token', { method: 'PUT', body: { token } });

export const getMyRiderProfile = () => request('/api/riders/me');
export const registerRider = body => request('/api/riders/me', { method: 'POST', body });
export const submitRiderKyc = documents => request('/api/riders/me/verification', { method: 'POST', body: { documents } });

// Upload compressed registration images into private Firebase Storage with owner metadata.
export async function uploadRiderKycImage(uid, documentType, dataUrl) {
  if (!uid || !/^data:image\/jpeg;base64,/.test(String(dataUrl || ''))) throw new Error('INVALID_KYC_IMAGE');
  const blob = await (await fetch(dataUrl)).blob();
  if (!blob.size || blob.size > 10 * 1024 * 1024) throw new Error('KYC_IMAGE_SIZE_INVALID');
  const safeType = String(documentType).replace(/[^a-z0-9_-]/gi, '_');
  const suffix = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const storagePath = `rider-kyc/${uid}/${safeType}-${suffix}.jpg`;
  await uploadBytes(ref(storage, storagePath), blob, { contentType: 'image/jpeg', customMetadata: { ownerUid: uid } });
  return storagePath;
}
