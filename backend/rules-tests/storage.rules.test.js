import { beforeAll, afterAll, beforeEach, test } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { ref, uploadBytes, getBytes } from 'firebase/storage';
import { readFileSync } from 'node:fs';

let env;
const bytes = new Uint8Array([1, 2, 3, 4]);
const storageFor = uid => env.authenticatedContext(uid).storage();
const adminStorage = () => env.authenticatedContext('admin-1', { role: 'admin' }).storage();
const upload = (storage, path, ownerUid, extra = {}) => uploadBytes(ref(storage, path), bytes, { contentType: 'image/jpeg', customMetadata: { ownerUid, ...extra } });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-cholvo',
    firestore: { rules: readFileSync('../firestore/firestore.rules.phase10', 'utf8') },
    storage: { rules: readFileSync('../storage.rules', 'utf8') }
  });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    await setDoc(doc(db, 'orders/order-1'), { customerUid: 'customer-1' });
    await setDoc(doc(db, 'deliveries/delivery-1'), { riderUid: 'rider-1', orderId: 'order-1', status: 'picked_up' });
  });
});

test('KYC upload is private and owner-scoped', async () => {
  const rider = storageFor('rider-1');
  await assertSucceeds(upload(rider, 'rider-kyc/rider-1/nid.jpg', 'rider-1'));
  await assertFails(getBytes(ref(storageFor('outsider'), 'rider-kyc/rider-1/nid.jpg')));
  await assertFails(upload(storageFor('outsider'), 'rider-kyc/rider-1/fake.jpg', 'outsider'));
});

test('KYC upload rejects missing ownership metadata and unsupported content type', async () => {
  const rider = storageFor('rider-1');
  await assertFails(uploadBytes(ref(rider, 'rider-kyc/rider-1/no-owner.jpg'), bytes, { contentType: 'image/jpeg' }));
  await assertFails(uploadBytes(ref(rider, 'rider-kyc/rider-1/script.js'), bytes, { contentType: 'application/javascript', customMetadata: { ownerUid: 'rider-1' } }));
});

test('delivery proof upload is restricted to the assigned rider and active delivery', async () => {
  const rider = storageFor('rider-1');
  await assertSucceeds(upload(rider, 'delivery-proof/delivery-1/photo.jpg', 'rider-1', { deliveryId: 'delivery-1' }));
  await assertFails(upload(storageFor('rider-2'), 'delivery-proof/delivery-1/fake.jpg', 'rider-2', { deliveryId: 'delivery-1' }));
  await assertFails(upload(rider, 'delivery-proof/delivery-1/wrong-metadata.jpg', 'rider-1', { deliveryId: 'other' }));
});

test('delivery proof read is limited to assigned rider, order customer and admins', async () => {
  await upload(storageFor('rider-1'), 'delivery-proof/delivery-1/photo.jpg', 'rider-1', { deliveryId: 'delivery-1' });
  await assertSucceeds(getBytes(ref(storageFor('customer-1'), 'delivery-proof/delivery-1/photo.jpg')));
  await assertSucceeds(getBytes(ref(storageFor('rider-1'), 'delivery-proof/delivery-1/photo.jpg')));
  await assertFails(getBytes(ref(storageFor('outsider'), 'delivery-proof/delivery-1/photo.jpg')));
  await assertSucceeds(getBytes(ref(adminStorage(), 'delivery-proof/delivery-1/photo.jpg')));
});
