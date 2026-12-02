// Firebase Emulator tests for the Phase 11 candidate rules.
//   transitional : ../firestore/firestore.rules.phase11            (legacy client writes still allowed, new server-only collections denied)
//   post-cutover : ../firestore/firestore.rules.phase11-postcutover (client write paths owned by the server API removed)
//
// STATUS: WRITTEN BUT NOT EXECUTED by the author. The authoring sandbox has no Firebase CLI, no network and no emulator.
// Until `npm run test:emulator:phase11` has been run and shown green on a machine with the emulator, these rules are UNVERIFIED
// at execution level (only the static comparison in ../tests/phase11-rules.test.js has run).
import { readFileSync } from 'node:fs';
import { describe, beforeAll, afterAll, beforeEach, test } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, writeBatch, serverTimestamp } from 'firebase/firestore';

const FILES = {
  transitional: '../firestore/firestore.rules.phase11',
  postcutover: '../firestore/firestore.rules.phase11-postcutover'
};

const bookFields = () => ({ vendor: 'Shop', phone: '01711111111', pickup: 'A', drop: 'B', customerName: 'C', customerPhone: '01722222222', ptype: 'Parcel', cod: 0, date: '2026-11-01', later: '' });
const orderDoc = (tn, extra = {}) => ({ ...bookFields(), tn, type: 'book', status: 'Order Received', merchantUid: null, createdAt: serverTimestamp(), ...extra });
const trackDoc = () => ({ status: 'Order Received', updatedAt: serverTimestamp() });

function suite(label, rulesFile, postCutover) {
  describe(`Phase 11 rules — ${label}`, () => {
    let env;
    beforeAll(async () => { env = await initializeTestEnvironment({ projectId: 'demo-cholvo', firestore: { rules: readFileSync(rulesFile, 'utf8') } }); });
    afterAll(() => env.cleanup());
    beforeEach(async () => {
      await env.clearFirestore();
      await env.withSecurityRulesDisabled(async c => {
        const db = c.firestore();
        await setDoc(doc(db, 'merchants/m1'), { blocked: false, phone: '01700000001' });
        await setDoc(doc(db, 'orders/CHV-AAAAAA'), { tn: 'CHV-AAAAAA', status: 'Order Received', merchantUid: 'm1' });
        await setDoc(doc(db, 'tracking/CHV-AAAAAA'), { status: 'Order Received' });
        await setDoc(doc(db, 'riders/rd1'), { name: 'R One', phone: '01700000010', active: true, approvalStatus: 'APPROVED', isOnline: false });
        await setDoc(doc(db, 'orders/CHV-RRRRRR'), { tn: 'CHV-RRRRRR', type: 'order', status: 'Order Received', merchantUid: null, riderId: 'rd1' });
        await setDoc(doc(db, 'tracking/CHV-RRRRRR'), { status: 'Order Received' });
        await setDoc(doc(db, 'customers/cu1'), { name: 'Cust', phone: '01733333333' });
        await setDoc(doc(db, 'restaurants/m1'), { active: true, name: 'Kebab' });
        await setDoc(doc(db, 'foodOrders/f1'), { customerUid: 'cu1', merchantUid: 'm1', restaurantId: 'm1', status: 'placed', items: [{ name: 'x', qty: 1 }], foodTotal: 100, deliveryFee: 20 });
      });
    });
    const guest = () => env.unauthenticatedContext().firestore();
    const user = u => env.authenticatedContext(u).firestore();
    const admin = () => env.authenticatedContext('adm', { role: 'super_admin', email: 'admin@cholvo.com' }).firestore();
    const book = (db, tn, extra = {}) => { const b = writeBatch(db); b.set(doc(db, 'orders/' + tn), orderDoc(tn, extra)); b.set(doc(db, 'tracking/' + tn), trackDoc()); return b.commit(); };
    const step = (db, tn, stage, status, withTrack) => { const b = writeBatch(db); b.update(doc(db, 'orders/' + tn), { riderStage: stage, status, updatedAt: serverTimestamp() }); if (withTrack) b.update(doc(db, 'tracking/' + tn), { status, updatedAt: serverTimestamp() }); return b.commit(); };

    // ---------- identical in both files
    test('server-only collections are closed to everyone, including admin', async () => {
      for (const path of ['deliveries/d1', 'dispatchJobs/d1', 'orderDeliveryLocks/legacy_CHV-AAAAAA', 'idempotencyRecords/i1', 'orderEvents/e1', 'adminAuditLogs/a1', 'riderPresence/rd1', 'riderActiveAssignments/rd1']) {
        for (const db of [admin(), user('m1'), user('rd1'), guest()]) { await assertFails(getDoc(doc(db, path))); await assertFails(setDoc(doc(db, path), { x: 1 })); }
      }
    });
    test('legacy admin e-mail alone grants nothing (claims required)', async () => {
      const emailOnly = env.authenticatedContext('legacy', { email: 'admin@cholvo.com' }).firestore();
      await assertFails(setDoc(doc(emailOnly, 'config/x'), { a: 1 }));
      await assertSucceeds(setDoc(doc(admin(), 'config/x'), { a: 1 }));
    });
    test('retained on purpose: guest booking and public tracking read', async () => {
      await assertSucceeds(book(guest(), 'CHV-BBBBBB'));
      await assertSucceeds(getDoc(doc(guest(), 'tracking/CHV-AAAAAA')));
    });
    test('guest still cannot forge merchant, rider or status fields', async () => {
      await assertFails(book(guest(), 'CHV-CCCCCC', { merchantUid: 'm1' }));
      await assertFails(book(guest(), 'CHV-DDDDDD', { riderName: 'fake' }));
      await assertFails(book(guest(), 'CHV-EEEEEE', { status: 'Delivered' }));
    });
    test('an active rider may register an FCM token', async () => {
      await assertSucceeds(updateDoc(doc(user('rd1'), 'riders/rd1'), { fcmToken: 'tok' }));
    });
    test('rider cannot approve themselves or change lifecycle fields', async () => {
      await assertFails(updateDoc(doc(user('rd1'), 'riders/rd1'), { approvalStatus: 'BLOCKED', active: false }));
      await assertFails(updateDoc(doc(user('rd1'), 'riders/rd1'), { status: 'active' }));
    });
    test('customer may still cancel a food order while it is placed', async () => {
      await assertSucceeds(updateDoc(doc(user('cu1'), 'foodOrders/f1'), { status: 'cancelled', updatedAt: serverTimestamp() }));
    });
    test('merchant may still cancel own order before pickup (kept until a server cancel endpoint exists)', async () => {
      const db = user('m1');
      const b = writeBatch(db);
      b.update(doc(db, 'orders/CHV-AAAAAA'), { status: 'Cancelled', updatedAt: serverTimestamp(), cancelledBy: 'merchant' });
      b.update(doc(db, 'tracking/CHV-AAAAAA'), { status: 'Cancelled', updatedAt: serverTimestamp() });
      await assertSucceeds(b.commit());
    });

    if (!postCutover) {
      // ---------- compatibility window: legacy client writes must still work
      test('[transitional] approved merchant can still book directly', () => assertSucceeds(book(user('m1'), 'CHV-GGGGGG', { merchantUid: 'm1' })));
      test('[transitional] rider can still advance own order and toggle online', async () => {
        await assertSucceeds(step(user('rd1'), 'CHV-RRRRRR', 'ACCEPTED', 'Order Received', false));
        await assertSucceeds(step(user('rd1'), 'CHV-RRRRRR', 'GOING_TO_PICKUP', 'Order Received', false));
        await assertSucceeds(updateDoc(doc(user('rd1'), 'riders/rd1'), { isOnline: true, lastLocationUpdate: serverTimestamp() }));
      });
      test('[transitional] merchant can still reject a placed food order', () => assertSucceeds(updateDoc(doc(user('m1'), 'foodOrders/f1'), { status: 'rejected', updatedAt: serverTimestamp() })));
      test('[transitional] admin can still change rider approvalStatus from the legacy panel', () => assertSucceeds(updateDoc(doc(admin(), 'riders/rd1'), { approvalStatus: 'BLOCKED' })));
    } else {
      // ---------- post-cutover: client write paths owned by the server API are closed
      test('[post-cutover] merchant can no longer create orders directly', () => assertFails(book(user('m1'), 'CHV-GGGGGG', { merchantUid: 'm1' })));
      test('[post-cutover] rider can no longer advance orders or write tracking / history', async () => {
        await assertFails(step(user('rd1'), 'CHV-RRRRRR', 'GOING_TO_PICKUP', 'Order Received', false));
        await assertFails(updateDoc(doc(user('rd1'), 'tracking/CHV-RRRRRR'), { status: 'Picked Up', updatedAt: serverTimestamp() }));
        await assertFails(setDoc(doc(user('rd1'), 'orders/CHV-RRRRRR/statusHistory/h1'), { stage: 'GOING_TO_PICKUP', by: 'rd1', role: 'rider', at: serverTimestamp() }));
      });
      test('[post-cutover] rider can no longer write isOnline / lat / lng directly', async () => {
        await assertFails(updateDoc(doc(user('rd1'), 'riders/rd1'), { isOnline: true, lastLocationUpdate: serverTimestamp() }));
        await assertFails(updateDoc(doc(user('rd1'), 'riders/rd1'), { lat: 22.3, lng: 91.8 }));
      });
      test('[post-cutover] merchant can no longer decide food orders directly; admin still can', async () => {
        await assertFails(updateDoc(doc(user('m1'), 'foodOrders/f1'), { status: 'rejected', updatedAt: serverTimestamp() }));
        await assertSucceeds(updateDoc(doc(admin(), 'foodOrders/f1'), { status: 'rejected' }));
      });
      test('[post-cutover] admin client can no longer change rider lifecycle fields or create riders; harmless edits still work', async () => {
        for (const patch of [{ approvalStatus: 'BLOCKED' }, { active: false }, { isOnline: true }, { status: 'active' }, { riderCode: '99999' }, { verification: {} }]) await assertFails(updateDoc(doc(admin(), 'riders/rd1'), patch));
        await assertFails(setDoc(doc(admin(), 'riders/r9'), { name: 'x', phone: '01700000009', active: true, approvalStatus: 'APPROVED' }));
        await assertSucceeds(updateDoc(doc(admin(), 'riders/rd1'), { name: 'Renamed' }));
      });
      test('[post-cutover] admin may still append order status history', () => assertSucceeds(setDoc(doc(admin(), 'orders/CHV-RRRRRR/statusHistory/h9'), { stage: 'ASSIGNED', by: 'adm', role: 'admin', at: serverTimestamp() })));
    }
  });
}

suite('transitional', FILES.transitional, false);
suite('post-cutover', FILES.postcutover, true);
