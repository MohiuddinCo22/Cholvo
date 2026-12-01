import test from 'node:test';
import assert from 'node:assert/strict';
import { updateLegacyOrderStatus } from '../functions/_shared/logistics/service.js';
import { FakeFirestore, opts } from './helpers/fake-firestore.js';

const admin = { uid: 'admin-user-0001', role: 'admin', email: 'admin@cholvo.test' };
const other = { uid: 'ops-user-0001', role: 'operations' };
const tn = 'CHV-ABC234';
function world({ orderStatus = 'Order Received', deliveryStatus = 'accepted', stage = 'accepted' } = {}) {
  const f = new FakeFirestore()
    .seed(`orders/${tn}`, { type: 'book', status: orderStatus, riderId: 'rider-0001', riderName: 'Rider One' })
    .seed(`tracking/${tn}`, { status: orderStatus, times: {} })
    .seed('orderDeliveryLocks/legacy_CHV-ABC234', { orderKey: 'legacy_CHV-ABC234', deliveryId: 'delivery-0001', riderUid: 'rider-0001', status: deliveryStatus })
    .seed('riderActiveAssignments/rider-0001', { deliveryId: 'delivery-0001', status: deliveryStatus })
    .seed('deliveries/delivery-0001', { deliveryId: 'delivery-0001', source: 'legacy_order', trackingNumber: tn, orderKey: 'legacy_CHV-ABC234', riderUid: 'rider-0001', status: deliveryStatus, stage });
  return f;
}

test('admin cancel closes delivery and releases rider/order locks atomically', async () => {
  const f = world();
  const result = await updateLegacyOrderStatus({}, admin, tn, { status: 'Cancelled' }, opts(f));
  assert.equal(result.status, 'Cancelled');
  assert.equal(f.plain(`orders/${tn}`).status, 'Cancelled');
  assert.equal(f.plain(`tracking/${tn}`).status, 'Cancelled');
  assert.equal(f.plain('deliveries/delivery-0001').status, 'cancelled');
  assert.equal(f.plain('orderDeliveryLocks/legacy_CHV-ABC234').status, 'cancelled');
  assert.equal(f.exists('riderActiveAssignments/rider-0001'), false);
  assert.equal(f.list_('adminAuditLogs').length, 2);
});

test('admin can record pickup and On the Way only in valid lifecycle order', async () => {
  const f = world();
  await updateLegacyOrderStatus({}, admin, tn, { status: 'Picked Up' }, opts(f));
  assert.equal(f.plain('deliveries/delivery-0001').status, 'picked_up');
  assert.equal(f.plain('riderActiveAssignments/rider-0001').status, 'picked_up');
  await updateLegacyOrderStatus({}, admin, tn, { status: 'On the Way' }, opts(f));
  assert.equal(f.plain('deliveries/delivery-0001').stage, 'going_to_customer');
  assert.equal(f.plain(`orders/${tn}`).riderStage, 'GOING_TO_CUSTOMER');
  assert.equal(f.plain(`tracking/${tn}`).status, 'On the Way');
});

test('Dropped Off is an admin arrival marker and does not release locks or mark Delivered', async () => {
  const f = world({ orderStatus: 'On the Way', deliveryStatus: 'picked_up', stage: 'going_to_customer' });
  await updateLegacyOrderStatus({}, admin, tn, { status: 'Dropped Off' }, opts(f));
  assert.equal(f.plain(`orders/${tn}`).status, 'Dropped Off');
  assert.equal(f.plain('deliveries/delivery-0001').status, 'picked_up');
  assert.equal(f.exists('riderActiveAssignments/rider-0001'), true);
  await assert.rejects(updateLegacyOrderStatus({}, admin, tn, { status: 'Delivered' }, opts(f)), e => e.code === 'INVALID_ORDER_STATUS');
});

test('admin status API rejects non-admins and invalid order transitions', async () => {
  const f = world();
  await assert.rejects(updateLegacyOrderStatus({}, other, tn, { status: 'Cancelled' }, opts(f)), e => e.code === 'ADMIN_ONLY');
  await assert.rejects(updateLegacyOrderStatus({}, admin, tn, { status: 'On the Way' }, opts(f)), e => e.code === 'INVALID_ORDER_TRANSITION');
  await assert.rejects(updateLegacyOrderStatus({}, admin, tn, { status: 'Delivered' }, opts(f)), e => e.code === 'INVALID_ORDER_STATUS');
});
