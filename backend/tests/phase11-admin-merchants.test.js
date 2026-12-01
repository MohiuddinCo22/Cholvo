import test from 'node:test';
import assert from 'node:assert/strict';
import { setMerchantBlocked, decideLegacyMerchantRequest, reviewMerchantVerification } from '../functions/_shared/admin/merchants.js';
import { FakeFirestore, opts } from './helpers/fake-firestore.js';
const admin = { uid: 'admin-user-0001', role: 'admin' };
const operator = { uid: 'ops-user-0001', role: 'operations' };

test('admin can block and unblock a legacy merchant with audit events', async () => {
  const f = new FakeFirestore().seed('merchants/merchant-uid-01', { phone: '01712345678', blocked: false });
  const blocked = await setMerchantBlocked({}, admin, 'merchant-uid-01', { blocked: true }, opts(f));
  assert.equal(blocked.blocked, true);
  assert.equal(f.plain('merchants/merchant-uid-01').blocked, true);
  await setMerchantBlocked({}, admin, 'merchant-uid-01', { blocked: false }, opts(f));
  assert.equal(f.plain('merchants/merchant-uid-01').blocked, false);
  assert.equal(f.list_('adminAuditLogs').length, 2);
});

test('merchant block endpoint rejects non-admins and missing merchants', async () => {
  const f = new FakeFirestore();
  await assert.rejects(setMerchantBlocked({}, operator, 'merchant-uid-01', { blocked: true }, opts(f)), e => e.code === 'ADMIN_ONLY');
  await assert.rejects(setMerchantBlocked({}, admin, 'merchant-uid-01', { blocked: true }, opts(f)), e => e.code === 'MERCHANT_NOT_FOUND');
});

test('legacy merchant registration approval atomically creates merchant and decides request', async () => {
  const f = new FakeFirestore().seed('merchantRequests/request-0001', { status: 'pending', mobile: '01712345678', businessName: 'Test Shop', branches: 2 });
  const result = await decideLegacyMerchantRequest({}, admin, 'request-0001', { decision: 'approve', merchantUid: 'merchant-uid-01' }, opts(f));
  assert.equal(result.status, 'approved');
  assert.equal(f.plain('merchantRequests/request-0001').merchantUid, 'merchant-uid-01');
  assert.equal(f.plain('merchants/merchant-uid-01').businessName, 'Test Shop');
  assert.equal(f.plain('merchants/merchant-uid-01').blocked, false);
  const replay = await decideLegacyMerchantRequest({}, admin, 'request-0001', { decision: 'approve', merchantUid: 'merchant-uid-01' }, opts(f));
  assert.equal(replay.replayed, true);
});

test('legacy merchant registration rejection changes request only', async () => {
  const f = new FakeFirestore().seed('merchantRequests/request-0002', { status: 'pending', mobile: '01812345678', businessName: 'Rejected Shop' });
  await decideLegacyMerchantRequest({}, admin, 'request-0002', { decision: 'reject' }, opts(f));
  assert.equal(f.plain('merchantRequests/request-0002').status, 'rejected');
  assert.equal(f.list_('merchants').length, 0);
});

test('canonical merchant verification review approves or rejects only submitted verification', async () => {
  const f = new FakeFirestore().seed('merchants/canonical-merchant-01', { schemaVersion: 1, merchantId: 'canonical-merchant-01', ownerUid: 'owner-uid-01', status: 'verification_submitted', verification: { status: 'submitted', documents: [{ type: 'business_license', storagePath: 'merchant-verification/canonical-merchant-01/license.pdf' }] } });
  const result = await reviewMerchantVerification({}, admin, 'canonical-merchant-01', { decision: 'approve' }, opts(f));
  const merchant = f.plain('merchants/canonical-merchant-01');
  assert.equal(result.status, 'active');
  assert.equal(merchant.status, 'active');
  assert.equal(merchant.verification.status, 'approved');
  await assert.rejects(reviewMerchantVerification({}, admin, 'canonical-merchant-01', { decision: 'reject' }, opts(f)), e => e.code === 'VERIFICATION_NOT_PENDING');
});

test('canonical merchant cannot be reactivated without approved verification', async () => {
  const f = new FakeFirestore().seed('merchants/canonical-merchant-02', { schemaVersion: 1, ownerUid: 'owner-uid-02', status: 'suspended', verification: { status: 'submitted' } });
  await assert.rejects(setMerchantBlocked({}, admin, 'canonical-merchant-02', { blocked: false }, opts(f)), e => e.code === 'MERCHANT_NOT_VERIFIED');
});
