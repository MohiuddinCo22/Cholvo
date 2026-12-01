import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const auth = await readFile(new URL('../src/auth.jsx', import.meta.url), 'utf8');
const api = await readFile(new URL('../src/riderApi.js', import.meta.url), 'utf8');
const firebase = await readFile(new URL('../src/firebase.js', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
const recovery = await import('../src/registrationRecovery.js');

test('rider registration sends profile through authenticated backend and submits KYC', () => {
  assert.match(auth, /registerRider\(\{/);
  assert.match(auth, /profile: profileData/);
  assert.match(auth, /submitRiderKyc\(docs\)/);
  assert.doesNotMatch(auth, /writeBatch\s*\(|serverTimestamp\s*\(|doc\(db,\s*['"]riders/);
});

test('KYC upload is private Storage with authenticated owner metadata and path scoped to UID', () => {
  assert.match(api, /rider-kyc\/\$\{uid\}/);
  assert.match(api, /customMetadata:\s*\{\s*ownerUid:\s*uid\s*\}/);
  assert.match(api, /uploadBytes\(ref\(storage, storagePath\)/);
  assert.match(api, /\/api\/riders\/me\/verification/);
  assert.match(firebase, /getStorage\(app/);
});


test('signed-in rider resumes incomplete registration after an app restart', () => {
  assert.match(app, /getMyRiderProfile\(\)/);
  assert.match(app, /shouldResumeRiderRegistration\(result\?\.rider\)/);
  assert.match(app, /error\?\.status === 404/);
  assert.match(app, /initialScreen=\{resumeRegistration \? 'register' : 'login'\}/);
  assert.match(auth, /let user = auth\.currentUser/);
  assert.match(auth, /if \(!auth\.currentUser\)/);
});

test('submitted and active riders do not get routed back into registration recovery', () => {
  assert.match(app, /shouldResumeRiderRegistration/);
  assert.match(app, /setResumeRegistration\(shouldResume\)/);
  assert.match(app, /updateHold\(shouldResume\)/);
});


test('registration recovery resumes only missing, pending or rejected rider profiles', () => {
  const shouldResume = recovery.shouldResumeRiderRegistration;
  assert.equal(shouldResume(null), true);
  assert.equal(shouldResume({ status: 'pending_verification' }), true);
  assert.equal(shouldResume({ status: 'rejected' }), true);
  assert.equal(shouldResume({ status: 'verification_submitted' }), false);
  assert.equal(shouldResume({ status: 'active' }), false);
  assert.equal(shouldResume({ status: 'suspended' }), false);
});
