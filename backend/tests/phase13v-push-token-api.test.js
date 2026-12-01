import test from 'node:test';
import assert from 'node:assert/strict';
import { updateRiderPushToken } from '../functions/_shared/logistics/service.js';

function harness(rider = { status: 'active', approvalStatus: 'APPROVED', active: true }) {
  const docs = { 'riders/rider_123': rider };
  const writes = [];
  const options = {
    runTransaction: async (_env, callback) => callback({
      get: async path => docs[path] || null,
      update: (path, patch) => { writes.push({ type: 'update', path, patch }); docs[path] = { ...docs[path], ...patch }; },
      create: (path, value) => writes.push({ type: 'create', path, value }),
      set: (path, value) => writes.push({ type: 'set', path, value }),
      delete: path => writes.push({ type: 'delete', path })
    })
  };
  return { docs, writes, options };
}

test('rider can register and remove push token through authenticated backend service', async () => {
  const h = harness();
  const registered = await updateRiderPushToken({}, { uid: 'rider_123', role: 'rider' }, { token: 'fcm-token-value-that-is-long-enough-123456' }, h.options);
  assert.deepEqual(registered, { ok: true, registered: true });
  assert.equal(h.docs['riders/rider_123'].fcmToken, 'fcm-token-value-that-is-long-enough-123456');
  const removed = await updateRiderPushToken({}, { uid: 'rider_123', role: 'rider' }, { token: null }, h.options);
  assert.deepEqual(removed, { ok: true, registered: false });
  assert.equal(h.docs['riders/rider_123'].fcmToken, null);
  assert.equal(h.writes.filter(x => x.type === 'create' && x.path.startsWith('adminAuditLogs/')).length, 2);
});

test('push token API rejects extra fields, malformed tokens and non-eligible riders', async () => {
  const h = harness();
  await assert.rejects(() => updateRiderPushToken({}, { uid: 'rider_123' }, { token: 'short' }, h.options), e => e.code === 'INVALID_PUSH_TOKEN');
  await assert.rejects(() => updateRiderPushToken({}, { uid: 'rider_123' }, { token: 'fcm-token-value-that-is-long-enough-123456', admin: true }, h.options), e => e.code === 'INVALID_PUSH_TOKEN');
  const suspended = harness({ status: 'suspended', approvalStatus: 'BLOCKED', active: false });
  await assert.rejects(() => updateRiderPushToken({}, { uid: 'rider_123' }, { token: 'fcm-token-value-that-is-long-enough-123456' }, suspended.options), e => e.code === 'RIDER_NOT_ELIGIBLE');
});
