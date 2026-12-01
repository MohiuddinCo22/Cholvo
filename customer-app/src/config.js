import { IS_STAGING } from './firebase.js';
const env = import.meta.env;

// Server functions of the Cholvo website (/api/route, /api/media). Override at build time with VITE_API_BASE_*.
export const API_BASE = (IS_STAGING ? env.VITE_API_BASE_STAGING : env.VITE_API_BASE_PRODUCTION)
  || (IS_STAGING ? 'https://dev-rider-management.cholvo.pages.dev' : 'https://cholvo.pages.dev');
export const PRIVACY_URL = API_BASE + '/privacy.html';
export const APP_VERSION = __APP_VERSION__;

// City the service runs in (addresses are completed with this before distance is calculated).
export const CITY = 'Chattogram';
// Map centre (Chattogram) used by the address picker.
export const CITY_CENTER = { lat: 22.3569, lng: 91.7832 };

// Home category tiles. `kind` decides which screen opens.
//   store  -> Browse list filtered by businessType   (restaurants / shops listed by merchants)
//   anything / parcel -> concierge and courier flows
export const CATEGORIES = [
  { id: 'food', icon: 'utensils', kind: 'store', type: 'Restaurant', hot: true },
  { id: 'mart', icon: 'basket', kind: 'store', type: 'Shop' },
  { id: 'pharmacy', icon: 'pill', kind: 'anything', preset: 'pharmacy' },
  { id: 'parcel', icon: 'box', kind: 'parcel' },
  { id: 'anything', icon: 'spark', kind: 'anything', any: true },
  { id: 'grocery', icon: 'bag', kind: 'anything', preset: 'grocery' },
  { id: 'document', icon: 'doc', kind: 'parcel', preset: 'Document' },
  { id: 'track', icon: 'pin', kind: 'track' },
];
