import test from 'node:test';
import assert from 'node:assert/strict';
import { sendRiderOfferPush } from '../functions/_shared/notifications/rider-offer-push.js';

test('FCM offer push sends delivery ID and server expiry to the registered rider token', async () => {
  const docs = {
    'riders/rider_123': { fcmToken: 'fcm-token-secret' },
    'deliveries/delivery_123': { deliveryId: 'delivery_123', riderUid: 'rider_123', status: 'offered', source: 'legacy_order', trackingNumber: 'CHV-ABC234', assignment: { expiresAt: '2026-11-28T12:00:20.000Z' } },
    'config/riderSystem': { notifTitle: 'New {tn}', notifBody: '{pickup} to {drop}' },
    'orders/CHV-ABC234': { pickup: 'Pickup Road', drop: 'Drop Road' }
  };
  let sent = null;
  const result = await sendRiderOfferPush({ FIREBASE_PROJECT_ID: 'cholvo-project' }, { deliveryId: 'delivery_123', riderUid: 'rider_123' }, {
    client: { get: async path => docs[path] || null },
    accessTokenProvider: async () => 'google-access-token',
    fetchImpl: async (url, init) => { sent = { url, init, body: JSON.parse(init.body) }; return { ok: true, status: 200 }; }
  });
  assert.deepEqual(result, { sent: true });
  assert.match(sent.url, /projects\/cholvo-project\/messages:send/);
  assert.equal(sent.body.message.token, 'fcm-token-secret');
  assert.equal(sent.body.message.data.deliveryId, 'delivery_123');
  assert.equal(sent.body.message.data.expiresAt, '2026-11-28T12:00:20.000Z');
  assert.equal(sent.body.message.notification.title, 'New CHV-ABC234');
  assert.equal(sent.body.message.notification.body, 'Pickup Road to Drop Road');
});

test('FCM sender skips safely when rider has no registered token or offer is no longer active', async () => {
  let fetchCount = 0;
  const noToken = await sendRiderOfferPush({ FIREBASE_PROJECT_ID: 'cholvo-project' }, { deliveryId: 'delivery_123', riderUid: 'rider_123' }, {
    client: { get: async path => path === 'riders/rider_123' ? {} : { deliveryId: 'delivery_123', riderUid: 'rider_123', status: 'offered' } },
    fetchImpl: async () => { fetchCount++; return { ok: true }; }
  });
  assert.deepEqual(noToken, { sent: false, reason: 'no_token' });
  assert.equal(fetchCount, 0);
});
