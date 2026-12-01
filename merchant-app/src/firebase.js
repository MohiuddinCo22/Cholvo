import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// Web config (public by design; security comes from firestore.rules).
const PROD = {
  apiKey: 'AIzaSyC5cZRg2y8uciG2IqCNfNUBbO1SdI-rxL4',
  authDomain: 'chovo-35252.firebaseapp.com',
  projectId: 'chovo-35252',
  appId: '1:324753082605:web:5b511ba890467441c524e4'
};
const STG = {
  apiKey: 'AIzaSyC2v6nsEdesLuRXg-xMRFRbUFkxq3_umkY',
  authDomain: 'cholvo-staging.firebaseapp.com',
  projectId: 'cholvo-staging',
  storageBucket: 'cholvo-staging.firebasestorage.app',
  messagingSenderId: '155242881751',
  appId: '1:155242881751:web:1b459c548f22806db20692'
};

// Chosen at build time: VITE_TARGET=production -> production, anything else -> staging.
export const IS_STAGING = import.meta.env.VITE_TARGET !== 'production';
const app = initializeApp(IS_STAGING ? STG : PROD);
export const auth = getAuth(app);
export const db = getFirestore(app);
