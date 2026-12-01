import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
const screen = await readFile(new URL('../src/BranchPickupSettings.jsx', import.meta.url), 'utf8');
const api = await readFile(new URL('../src/cholvoApi.js', import.meta.url), 'utf8');
const endpoint = await readFile(new URL('../../backend/functions/api/merchants/[merchantId]/branches.js', import.meta.url), 'utf8');

test('Merchant profile exposes branch pickup GPS management', () => {
  assert.match(app, /BranchPickupSettings/);
  assert.match(app, /Branch Pickup GPS সেট করুন/);
});

test('Branch GPS screen reads owned branches and saves coordinates through authenticated PATCH', () => {
  assert.ok(screen.includes('getMerchantApi(`/merchants/${encodeURIComponent(merchantId)}/branches`)'));
  assert.ok(screen.includes('patchMerchantApi(`/merchants/${encodeURIComponent(merchantId)}/branches/${encodeURIComponent(branch.branchId)}`'));
  assert.match(screen, /getCurrentPosition/);
  assert.match(api, /CapacitorHttp\.patch/);
  assert.match(endpoint, /onRequestGet/);
});

test('Merchant parcel booking uses the authenticated legacy parcel API and idempotency key', async () => {
  const booking = await readFile(new URL('../src/BookingForm.jsx', import.meta.url), 'utf8');
  assert.match(booking, /postMerchantApi\('\/legacy\/parcels'/);
  assert.match(booking, /idempotencyKey: attempt\.idempotencyKey/);
  assert.doesNotMatch(booking, /writeBatch|batch\.commit|doc\(db, 'orders'/);
  assert.match(api, /headers\['Idempotency-Key'\] = options\.idempotencyKey/);
});
