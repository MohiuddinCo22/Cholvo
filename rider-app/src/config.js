// Everything that depends on WHERE the app is hosted lives here (or in the VITE_* variables set at build time).
// Moving to a new host / domain = change these values; no other file needs to be touched.
import { IS_STAGING } from './firebase.js';
const env = import.meta.env;

// Address of the server functions (/api/rider-otp ...). Set VITE_API_BASE_STAGING / VITE_API_BASE_PRODUCTION when building.
export const API_BASE = (IS_STAGING ? env.VITE_API_BASE_STAGING : env.VITE_API_BASE_PRODUCTION)
  || (IS_STAGING ? 'https://dev-rider-management.cholvo.pages.dev' : 'https://cholvo.pages.dev');
export const PRIVACY_URL = env.VITE_PRIVACY_URL || (API_BASE + '/privacy.html');

// Comes from package.json (the single place where the version number is changed; the build also writes it into the Android app).
export const APP_VERSION = __APP_VERSION__;
export const VEHICLES = ['Cycle', 'E-bike', 'Bike'];
export const DOC_TYPES = ['NID', 'Passport', 'Birth Certificate'];
export const RELATIONS = ['Father', 'Mother', 'Spouse', 'Brother', 'Sister', 'Son / Daughter', 'Friend', 'Other'];

// Open delivery zones per district. Only Chattogram is open now: add a district here to open it.
export const ZONES = {
  Chattogram: ['Chattogram EPZ', 'Chattogram Chawkbazar', 'Chattogram GEC', 'Chattogram Agrabad'],
};

// Map (OpenStreetMap, no key needed). To use another map company later, change `tiles`.
export const MAP = { center: [22.3569, 91.7832], zoom: 13, tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© OpenStreetMap' };

export const DISTRICTS = ['Bagerhat', 'Bandarban', 'Barguna', 'Barishal', 'Bhola', 'Bogura', 'Brahmanbaria', 'Chandpur', 'Chapainawabganj', 'Chattogram', 'Chuadanga', 'Cumilla', "Cox's Bazar", 'Dhaka', 'Dinajpur', 'Faridpur', 'Feni', 'Gaibandha', 'Gazipur', 'Gopalganj', 'Habiganj', 'Jamalpur', 'Jashore', 'Jhalokati', 'Jhenaidah', 'Joypurhat', 'Khagrachhari', 'Khulna', 'Kishoreganj', 'Kurigram', 'Kushtia', 'Lakshmipur', 'Lalmonirhat', 'Madaripur', 'Magura', 'Manikganj', 'Meherpur', 'Moulvibazar', 'Munshiganj', 'Mymensingh', 'Naogaon', 'Narail', 'Narayanganj', 'Narsingdi', 'Natore', 'Netrokona', 'Nilphamari', 'Noakhali', 'Pabna', 'Panchagarh', 'Patuakhali', 'Pirojpur', 'Rajbari', 'Rajshahi', 'Rangamati', 'Rangpur', 'Satkhira', 'Shariatpur', 'Sherpur', 'Sirajganj', 'Sunamganj', 'Sylhet', 'Tangail', 'Thakurgaon'];
