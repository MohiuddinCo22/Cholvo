import test from 'node:test';
import assert from 'node:assert/strict';
import { getDispatchHistory } from '../functions/_shared/admin/dispatch-history.js';

test('Admin dispatch history returns only delivery lifecycle audit events', async () => {
  const rows = [
    { id: 'e1', targetType: 'delivery', action: 'delivery.auto_offer', targetId: 'delivery_1', actorRole: 'system', createdAt: '2026-11-28T12:00:00.000Z', metadata: { riderUid: 'rider_1' } },
    { id: 'e2', targetType: 'delivery', action: 'dispatch.retry.requested', targetId: 'delivery_1', actorRole: 'admin', createdAt: '2026-11-28T12:01:00.000Z' },
    { id: 'e3', targetType: 'merchant', action: 'merchant.block', targetId: 'merchant_1' },
    { id: 'e4', targetType: 'delivery', action: 'unrelated.action', targetId: 'delivery_2' }
  ];
  const result = await getDispatchHistory({}, { uid: 'admin_123', role: 'admin' }, { listCollection: async () => rows, getDocument: async () => null });
  assert.equal(result.count, 2);
  assert.deepEqual(result.items.map(item => item.action), ['delivery.auto_offer', 'dispatch.retry.requested']);
});

test('dispatch history is admin-only', async () => {
  await assert.rejects(() => getDispatchHistory({}, { uid: 'rider_123', role: 'rider' }, { listCollection: async () => [], getDocument: async () => null }), error => error.code === 'ADMIN_ONLY');
});
