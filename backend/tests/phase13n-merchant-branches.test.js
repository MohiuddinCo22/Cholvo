import test from 'node:test';
import assert from 'node:assert/strict';
import { listMerchantBranches } from '../functions/_shared/merchant/branches.js';

test('merchant branch listing returns only the merchant owned branch fields', async () => {
  const docs = {
    'merchants/merchant_123': { ownerUid: 'owner_1' },
    'branches/b1': { branchId: 'b1', merchantId: 'merchant_123', name: 'Main', address: 'Main Road', active: true, pickupLocation: { latitude: 22.3, longitude: 91.8 }, serviceAreaId: 'ctg_core', privateSecret: 'omit' }
  };
  const result = await listMerchantBranches({}, { uid: 'owner_1' }, 'merchant_123', {
    getDocument: async path => docs[path] || null,
    listCollection: async () => [docs['branches/b1'], { branchId: 'b2', merchantId: 'other_merchant', name: 'Other' }]
  });
  assert.equal(result.branches.length, 1);
  assert.equal(result.branches[0].branchId, 'b1');
  assert.deepEqual(result.branches[0].pickupLocation, { latitude: 22.3, longitude: 91.8 });
  assert.equal(Object.hasOwn(result.branches[0], 'privateSecret'), false);
});

test('branch listing requires owner or branch.manage permission', async () => {
  const docs = {
    'merchants/merchant_123': { ownerUid: 'owner_1' },
    'merchantStaff/merchant_123_staff_1': { active: true, permissions: ['catalog.manage'] }
  };
  await assert.rejects(() => listMerchantBranches({}, { uid: 'staff_1' }, 'merchant_123', {
    getDocument: async path => docs[path] || null,
    listCollection: async () => []
  }), error => error.code === 'MERCHANT_SCOPE_DENIED');
});
