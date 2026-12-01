/**
 * Provision the CHOLVO staging admin identity.
 *
 * Run only in a trusted local environment. Never commit or share service-account
 * credentials. This script is hard-locked to the cholvo-staging Firebase project.
 *
 * Required environment:
 *   FIREBASE_SERVICE_ACCOUNT_JSON='{"type":"service_account", ...}'
 *
 * Usage:
 *   node scripts/set-admin-role.mjs <firebase-auth-uid> admin
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const [uid, role] = process.argv.slice(2);

if (!uid || role !== 'admin') {
  throw new Error('Usage: node scripts/set-admin-role.mjs <uid> admin');
}

const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (!raw) {
  throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is required.');
}

let serviceAccount;
try {
  serviceAccount = JSON.parse(raw);
} catch {
  throw new Error('Invalid service account JSON.');
}

if (serviceAccount.project_id !== 'cholvo-staging') {
  throw new Error('BLOCKED: Service Account is not for cholvo-staging.');
}

const app = initializeApp({
  credential: cert(serviceAccount),
  projectId: 'cholvo-staging'
}, 'cholvo-staging-admin-bootstrap');

const auth = getAuth(app);
const db = getFirestore(app);

// Verify the target Firebase Auth account exists before changing Firestore.
const user = await auth.getUser(uid);
const membershipRef = db.collection('adminMemberships').doc(uid);
const membershipSnap = await membershipRef.get();

if (membershipSnap.exists) {
  const existingMembership = membershipSnap.data() || {};
  if (existingMembership.role !== 'admin' || existingMembership.active !== true) {
    throw new Error(
      'BLOCKED: An adminMemberships document already exists but is not an active admin. Review it manually before retrying.'
    );
  }
} else {
  await membershipRef.create({
    role: 'admin',
    active: true,
    permissions: [],
    scopes: {},
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });
}

// Preserve unrelated custom claims; only set the admin role.
await auth.setCustomUserClaims(uid, {
  ...(user.customClaims || {}),
  role: 'admin'
});

console.log('SUCCESS: cholvo-staging admin membership and custom claim are provisioned.');
console.log('Next: sign out and sign in again (or force-refresh the ID token), then retest the admin API.');
