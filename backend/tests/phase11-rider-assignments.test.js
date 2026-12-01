import test from 'node:test';
import assert from 'node:assert/strict';
import { listRiderAssignments } from '../functions/_shared/logistics/service.js';

test('rider assignments return only live assignments belonging to the authenticated rider', async () => {
  const riderUid = 'rider-1';
  const rows = [
    { deliveryId: 'd-live', riderUid, source: 'legacy_order', trackingNumber: 'CHV-ABC234', orderId: 'CHV-ABC234', status: 'offered', stage: 'offered', assignment: { offeredAt: '2026-11-28T10:00:00.000Z', expiresAt: '2026-11-28T10:00:20.000Z' } },
    { deliveryId: 'd-done', riderUid, source: 'legacy_order', trackingNumber: 'CHV-ABC235', orderId: 'CHV-ABC235', status: 'delivered', stage: 'delivered' },
    { deliveryId: 'd-other', riderUid: 'rider-2', source: 'legacy_order', trackingNumber: 'CHV-ABC236', orderId: 'CHV-ABC236', status: 'accepted', stage: 'accepted' }
  ];
  const docs = {
    'orders/CHV-ABC234': { type: 'food', status: 'Order Received', riderId: riderUid, vendor: 'Cafe', pickup: 'Pickup Road', customerName: 'Buyer', drop: 'Drop Road', customerPhone: '01812345678', cod: 250 },
    'orders/CHV-ABC235': { type: 'parcel', status: 'Delivered', riderId: riderUid }
  };
  const result = await listRiderAssignments({}, { uid: riderUid, role: 'rider' }, {
    listCollection: async () => rows,
    getDocument: async path => docs[path] || null
  });
  assert.equal(result.assignments.length, 1);
  assert.equal(result.assignments[0].deliveryId, 'd-live');
  assert.equal(result.assignments[0].order.id, 'd-live');
  assert.equal(result.assignments[0].order.tn, 'CHV-ABC234');
  assert.equal(result.assignments[0].order.type, 'food');
  assert.equal(result.assignments[0].order.riderStage, 'ASSIGNED');
  assert.equal(result.assignments[0].order.customerPhone, '01812345678');
  assert.equal(result.assignments[0].order.riderAssignedAt, '2026-11-28T10:00:00.000Z');
  assert.equal(result.assignments[0].order.offerExpiresAt, '2026-11-28T10:00:20.000Z');
});

test('rider assignment details are omitted when the legacy order is missing or no longer assigned to this rider', async () => {
  const result = await listRiderAssignments({}, { uid: 'rider-1' }, {
    listCollection: async () => [
      { deliveryId: 'missing', riderUid: 'rider-1', source: 'legacy_order', trackingNumber: 'CHV-ABC234', status: 'accepted' }
    ],
    getDocument: async () => ({ type: 'parcel', status: 'Order Received', riderId: 'rider-2' })
  });
  assert.deepEqual(result.assignments, []);
});

test('canonical merchant-order assignments expose only rider delivery fields and legacy UI stage labels', async () => {
  const riderUid = 'rider-1';
  const docs = {
    'orders/order-1': { orderId: 'order-1', customerUid: 'customer-1', orderType: 'food', status: 'accepted', paymentMethod: 'cod', pricing: { totalBeforeDeliveryFee: 420 }, deliveryAddress: { recipientName: 'Recipient', phone: '01811111111', addressLine: 'Drop Street' }, createdAt: '2026-11-01T10:00:00.000Z' },
    'merchantOrders/mo-1': { orderId: 'order-1', merchantId: 'merchant-1', branchId: 'branch-1', status: 'accepted', items: [{ quantity: 2, productName: 'Rice' }] },
    'merchants/merchant-1': { name: 'Cholvo Kitchen' },
    'branches/branch-1': { address: { addressLine: 'Pickup Street' } }
  };
  const result = await listRiderAssignments({}, { uid: riderUid }, {
    listCollection: async () => [{ deliveryId: 'delivery-1', riderUid, source: 'merchant_order', orderId: 'order-1', merchantOrderId: 'mo-1', merchantId: 'merchant-1', status: 'accepted', stage: 'going_to_pickup', assignment: { offeredAt: '2026-11-28T10:00:00.000Z', expiresAt: '2026-11-28T10:00:20.000Z' } }],
    getDocument: async path => docs[path] || null
  });
  assert.equal(result.assignments.length, 1);
  const order = result.assignments[0].order;
  assert.equal(order.id, 'delivery-1');
  assert.equal(order.type, 'food');
  assert.equal(order.status, 'Order Received');
  assert.equal(order.riderStage, 'GOING_TO_PICKUP');
  assert.equal(order.vendor, 'Cholvo Kitchen');
  assert.equal(order.pickup, 'Pickup Street');
  assert.equal(order.drop, 'Drop Street');
  assert.equal(order.cod, 420);
  assert.equal(order.product, '2× Rice');
  assert.equal(Object.hasOwn(order, 'customerUid'), false);
});
