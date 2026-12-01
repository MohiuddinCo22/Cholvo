import test from 'node:test';
import assert from 'node:assert/strict';
import { unassignLegacyRider } from '../functions/_shared/admin/unassign-legacy.js';

function fake(initial) {
  const docs = new Map(Object.entries(initial));
  const runTransaction = async (_env, callback) => callback({
    get: async path => docs.has(path) ? structuredClone(docs.get(path)) : null,
    update: (path, patch) => { if (!docs.has(path)) throw new Error('missing'); docs.set(path, { ...docs.get(path), ...structuredClone(patch) }); },
    patch: (path, patch) => { if (!docs.has(path)) throw new Error('missing'); docs.set(path, { ...docs.get(path), ...structuredClone(patch) }); },
    set: (path, data) => docs.set(path, structuredClone(data)),
    delete: path => docs.delete(path),
    create: (path, data) => docs.set(path, structuredClone(data))
  });
  return { docs, runTransaction };
}

test('Admin unassign atomically closes an offered delivery and releases rider/order locks', async () => {
  const f = fake({
    'orders/CHV-ABC234': { status: 'Order Received', riderId: 'rider_123' },
    'orderDeliveryLocks/legacy_CHV-ABC234': { deliveryId: 'delivery_123', orderKey: 'legacy_CHV-ABC234' },
    'deliveries/delivery_123': { deliveryId: 'delivery_123', riderUid: 'rider_123', status: 'offered' },
    'riderActiveAssignments/rider_123': { riderUid: 'rider_123', assignments: { delivery_123: { deliveryId: 'delivery_123', status: 'offered' } }, activeCount: 1 },
    'dispatchJobs/delivery_123': { deliveryId: 'delivery_123', state: 'offered' }
  });
  const result = await unassignLegacyRider({}, { uid: 'admin_123', role: 'admin' }, 'CHV-ABC234', f);
  assert.equal(result.status, 'unassigned');
  assert.equal(f.docs.get('deliveries/delivery_123').status, 'cancelled');
  assert.equal(f.docs.has('orderDeliveryLocks/legacy_CHV-ABC234'), false);
  assert.equal(f.docs.has('riderActiveAssignments/rider_123'), false);
  assert.equal(f.docs.get('dispatchJobs/delivery_123').state, 'waiting_admin');
  assert.equal(f.docs.get('dispatchJobs/delivery_123').previousRiderUid, 'rider_123');
  assert.equal(f.docs.get('orders/CHV-ABC234').riderId, null);
});

test('Admin unassign rejects accepted deliveries and non-admin users', async () => {
  const f = fake({
    'orders/CHV-ABC234': { status: 'Order Received', riderId: 'rider_123' },
    'orderDeliveryLocks/legacy_CHV-ABC234': { deliveryId: 'delivery_123' },
    'deliveries/delivery_123': { deliveryId: 'delivery_123', riderUid: 'rider_123', status: 'accepted' }
  });
  await assert.rejects(() => unassignLegacyRider({}, { uid: 'admin_123', role: 'admin' }, 'CHV-ABC234', f), error => error.code === 'DELIVERY_ALREADY_ACCEPTED');
  await assert.rejects(() => unassignLegacyRider({}, { uid: 'rider_123', role: 'rider' }, 'CHV-ABC234', f), error => error.code === 'ADMIN_ONLY');
});
