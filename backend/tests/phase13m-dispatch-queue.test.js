import test from 'node:test';
import assert from 'node:assert/strict';
import { getDispatchQueue } from '../functions/_shared/admin/dispatch-queue.js';

test('admin dispatch queue combines waiting and needs-candidate jobs with bounded delivery summaries', async () => {
  const jobs = {
    waiting_admin: [{ deliveryId: 'd-wait', state: 'waiting_admin', reason: 'missing_pickup_gps', attempt: 1, updatedAt: '2026-11-28T10:02:00.000Z' }],
    needs_candidate: [{ deliveryId: 'd-next', state: 'needs_candidate', reason: 'initial_dispatch', attempt: 0, updatedAt: '2026-11-28T10:01:00.000Z' }]
  };
  const docs = {
    'deliveries/d-wait': { deliveryId: 'd-wait', source: 'legacy_order', trackingNumber: 'CHV-ABC234', status: 'queued' },
    'orders/CHV-ABC234': { type: 'parcel', pickup: 'Pickup Road', drop: 'Drop Road', name: 'Buyer' },
    'deliveries/d-next': { deliveryId: 'd-next', source: 'merchant_order', orderId: 'order-1', merchantOrderId: 'mo-1', status: 'queued' },
    'orders/order-1': { orderId: 'order-1', orderType: 'food', deliveryAddress: { recipientName: 'Recipient', addressLine: 'Drop Street' } },
    'merchantOrders/mo-1': { merchantId: 'merchant-1', branchId: 'branch-1' },
    'branches/branch-1': { address: { addressLine: 'Pickup Street' } }
  };
  const result = await getDispatchQueue({}, { uid: 'admin-1', role: 'admin' }, {
    listCollection: async (_path, query) => jobs[query.filters[0].value],
    getDocument: async path => docs[path] || null
  });
  assert.equal(result.count, 2);
  assert.equal(result.items[0].deliveryId, 'd-wait');
  assert.equal(result.items[0].order.reference, 'CHV-ABC234');
  assert.equal(result.items[0].order.pickup, 'Pickup Road');
  assert.equal(result.items[0].trackingNumber, 'CHV-ABC234');
  assert.equal(result.items[1].order.pickup, 'Pickup Street');
  assert.equal(result.items[1].merchantOrderId, 'mo-1');
});

test('dispatch queue rejects non-admin users', async () => {
  await assert.rejects(() => getDispatchQueue({}, { uid: 'rider-1', role: 'rider' }, {
    listCollection: async () => [], getDocument: async () => null
  }), error => error.code === 'ADMIN_ONLY');
});

import { retryDispatchJob } from '../functions/_shared/admin/dispatch-retry.js';

function fakeTransaction(initial) {
  const docs = new Map(Object.entries(initial));
  const writes = [];
  const runTransaction = async (_env, callback) => callback({
    get: async path => docs.has(path) ? structuredClone(docs.get(path)) : null,
    update: (path, patch) => { if (!docs.has(path)) throw new Error('missing document'); docs.set(path, { ...docs.get(path), ...structuredClone(patch) }); writes.push(path); },
    create: (path, data) => { docs.set(path, structuredClone(data)); writes.push(path); }
  });
  return { docs, writes, runTransaction };
}

test('admin retry moves a waiting job back to needs_candidate only when pickup GPS is valid', async () => {
  const fake = fakeTransaction({
    'dispatchJobs/delivery_0001': { deliveryId: 'd1', state: 'waiting_admin', reason: 'no_eligible_rider', attempt: 2 },
    'deliveries/delivery_0001': { deliveryId: 'd1', source: 'legacy_order', trackingNumber: 'CHV-ABC234', orderKey: 'legacy:CHV-ABC234', status: 'queued' },
    'orders/CHV-ABC234': { status: 'Order Received', pickupLocation: { latitude: 22.3, longitude: 91.8 } }
  });
  const result = await retryDispatchJob({}, { uid: 'admin_1', role: 'admin' }, 'delivery_0001', fake);
  assert.equal(result.state, 'needs_candidate');
  assert.equal(fake.docs.get('dispatchJobs/delivery_0001').reason, 'admin_retry');
  assert.equal(fake.writes.length, 2);
});

test('admin retry refuses a missing pickup GPS and non-admin actor', async () => {
  const fake = fakeTransaction({
    'dispatchJobs/delivery_0001': { deliveryId: 'd1', state: 'waiting_admin' },
    'deliveries/delivery_0001': { deliveryId: 'd1', source: 'legacy_order', trackingNumber: 'CHV-ABC234', status: 'queued' },
    'orders/CHV-ABC234': { status: 'Order Received' }
  });
  await assert.rejects(() => retryDispatchJob({}, { uid: 'admin_1', role: 'admin' }, 'delivery_0001', fake), error => error.code === 'PICKUP_GPS_REQUIRED');
  await assert.rejects(() => retryDispatchJob({}, { uid: 'rider_1', role: 'rider' }, 'delivery_0001', fake), error => error.code === 'ADMIN_ONLY');
});
