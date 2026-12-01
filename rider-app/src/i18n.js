import { useEffect, useState } from 'react';

// Add a language = one entry in LANGS + one block in DICT. Missing keys fall back to English, then to the key.
export const LANGS = [
  { code: 'bn', name: 'বাংলা' },
  { code: 'en', name: 'English' },
];

const DICT = {
  en: {
    tagline: 'Everything Moves With Cholvo',
    login: 'Rider Login', loginSub: 'Sign in to start delivering',
    phone: 'Phone number (01XXXXXXXXX)', password: 'Password', signIn: 'Sign in', wait: 'Please wait…',
    badLogin: 'Wrong phone number or password.', tooMany: 'Too many attempts. Try again later.', loginFail: 'Could not sign in. Check your internet.',
    notRider: 'This account is not a Cholvo rider account.',
    pendingTitle: 'Approval pending', pendingBody: 'Your account is waiting for approval from Cholvo. You will be able to deliver once it is approved.',
    blockedTitle: 'Account blocked', blockedBody: 'This rider account is blocked. Please contact Cholvo support.',
    inactiveTitle: 'Account inactive', inactiveBody: 'This rider account is switched off. Please contact Cholvo support.',
    logout: 'Log out',
    hello: 'Hello', online: 'ONLINE', offline: 'OFFLINE', youAreOnline: 'You are online', youAreOffline: 'You are offline',
    activeDeliveries: 'Active deliveries', todayCompleted: 'Completed today', todayEarnings: "Today's earnings", todayCod: "Today's COD collected",
    waiting: 'Waiting for new delivery', goOnline: 'Go online to receive deliveries.', noActive: 'No active deliveries.',
    newDelivery: 'New delivery assigned!',
    loadFail: 'Could not load deliveries. Tell Cholvo support',
    navHome: 'Home', navHistory: 'History', navProfile: 'Profile',
    parcel: 'Parcel', orderAnything: 'Order Anything', food: 'Food',
    pickup: 'PICKUP', dropoff: 'DROP-OFF', details: 'DELIVERY DETAILS', cod: 'COD', name: 'Name', contact: 'Contact', address: 'Address',
    notes: 'Notes', navigate: 'Navigate', call: 'Call', viewDetails: 'View details',
    mediaNote: 'The customer sent a voice message or photos. Ask Cholvo support if you need them.',
    back: 'Back',
    'stage.ASSIGNED': 'Assigned', 'stage.GOING_TO_PICKUP': 'Going to pickup', 'stage.ARRIVED_PICKUP': 'At pickup',
    'stage.PICKED_UP': 'Picked up', 'stage.GOING_TO_CUSTOMER': 'Going to customer', 'stage.DELIVERED': 'Delivered',
    'act.GOING_TO_PICKUP': 'START PICKUP', 'act.ARRIVED_PICKUP': 'ARRIVED AT PICKUP', 'act.PICKED_UP': 'CONFIRM PICKUP',
    'act.GOING_TO_CUSTOMER': 'START DELIVERY', 'act.DELIVERED': 'MARK AS DELIVERED',
    'ask.PICKED_UP': 'Confirm that you have picked up the order?', 'ask.DELIVERED': 'Confirm that the order is delivered to the customer?',
    askCod: 'Collect this cash from the customer: ',
    stepFail: 'Could not update. Check your internet and try again.', stepDenied: 'Not allowed. The order may have been changed by Cholvo.',
    history: 'Delivery history', today: 'Today', week: 'Week', month: 'Month', all: 'All', delivered: 'Delivered', returned: 'Returned',
    noHistory: 'No deliveries found.', earningsSoon: 'Soon',
    profile: 'Profile', riderId: 'Rider ID', vehicle: 'Vehicle', status: 'Account status', language: 'Language',
    support: 'Support', callSupport: 'Call Cholvo Support', whatsappSupport: 'WhatsApp Support', reportProblem: 'Technical problem report',
    supportNone: 'Support contact is not set yet.',
    stagingBanner: 'STAGING — test data only',
  },
  bn: {
    tagline: 'Everything Moves With Cholvo',
    login: 'রাইডার লগইন', loginSub: 'ডেলিভারি শুরু করতে লগইন করুন',
    phone: 'ফোন নম্বর (01XXXXXXXXX)', password: 'পাসওয়ার্ড', signIn: 'লগইন করুন', wait: 'অপেক্ষা করুন…',
    badLogin: 'ফোন নম্বর বা পাসওয়ার্ড ভুল।', tooMany: 'অনেকবার চেষ্টা হয়েছে। একটু পরে আবার চেষ্টা করুন।', loginFail: 'লগইন করা যায়নি। ইন্টারনেট পরীক্ষা করুন।',
    notRider: 'এটি Cholvo রাইডার অ্যাকাউন্ট নয়।',
    pendingTitle: 'অনুমোদনের অপেক্ষায়', pendingBody: 'আপনার অ্যাকাউন্ট Cholvo-র অনুমোদনের অপেক্ষায় আছে। অনুমোদন হলে আপনি ডেলিভারি করতে পারবেন।',
    blockedTitle: 'অ্যাকাউন্ট ব্লক করা আছে', blockedBody: 'এই রাইডার অ্যাকাউন্ট ব্লক করা আছে। Cholvo সাপোর্টে যোগাযোগ করুন।',
    inactiveTitle: 'অ্যাকাউন্ট বন্ধ', inactiveBody: 'এই রাইডার অ্যাকাউন্ট বন্ধ আছে। Cholvo সাপোর্টে যোগাযোগ করুন।',
    logout: 'লগ আউট',
    hello: 'হ্যালো', online: 'ONLINE', offline: 'OFFLINE', youAreOnline: 'আপনি অনলাইনে আছেন', youAreOffline: 'আপনি অফলাইনে আছেন',
    activeDeliveries: 'চলমান ডেলিভারি', todayCompleted: 'আজ সম্পন্ন', todayEarnings: 'আজকের আয়', todayCod: 'আজকের COD সংগ্রহ',
    waiting: 'নতুন ডেলিভারির অপেক্ষায়', goOnline: 'ডেলিভারি পেতে অনলাইন হোন।', noActive: 'কোনো চলমান ডেলিভারি নেই।',
    newDelivery: 'নতুন ডেলিভারি পেয়েছেন!',
    loadFail: 'ডেলিভারি লোড হয়নি। Cholvo সাপোর্টকে জানান',
    navHome: 'হোম', navHistory: 'ইতিহাস', navProfile: 'প্রোফাইল',
    parcel: 'পার্সেল', orderAnything: 'Order Anything', food: 'খাবার',
    pickup: 'পিকআপ', dropoff: 'ডেলিভারি ঠিকানা', details: 'ডেলিভারির তথ্য', cod: 'COD', name: 'নাম', contact: 'যোগাযোগ', address: 'ঠিকানা',
    notes: 'নোট', navigate: 'নেভিগেট', call: 'কল', viewDetails: 'বিস্তারিত',
    mediaNote: 'কাস্টমার ভয়েস বা ছবি পাঠিয়েছেন। দরকার হলে Cholvo সাপোর্টে জিজ্ঞেস করুন।',
    back: 'ফিরে যান',
    'stage.ASSIGNED': 'নতুন', 'stage.GOING_TO_PICKUP': 'পিকআপে যাচ্ছেন', 'stage.ARRIVED_PICKUP': 'পিকআপে পৌঁছেছেন',
    'stage.PICKED_UP': 'পিকআপ হয়েছে', 'stage.GOING_TO_CUSTOMER': 'কাস্টমারের কাছে যাচ্ছেন', 'stage.DELIVERED': 'ডেলিভারি হয়েছে',
    'act.GOING_TO_PICKUP': 'পিকআপে যান', 'act.ARRIVED_PICKUP': 'পিকআপে পৌঁছেছি', 'act.PICKED_UP': 'পিকআপ নিশ্চিত করুন',
    'act.GOING_TO_CUSTOMER': 'ডেলিভারি শুরু করুন', 'act.DELIVERED': 'ডেলিভারি সম্পন্ন',
    'ask.PICKED_UP': 'আপনি কি অর্ডারটি পিকআপ করেছেন?', 'ask.DELIVERED': 'কাস্টমারকে অর্ডার বুঝিয়ে দিয়েছেন?',
    askCod: 'কাস্টমারের কাছ থেকে এই টাকা নিন: ',
    stepFail: 'আপডেট হয়নি। ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন।', stepDenied: 'অনুমতি নেই। Cholvo হয়তো অর্ডার বদলেছে।',
    history: 'ডেলিভারির ইতিহাস', today: 'আজ', week: 'সপ্তাহ', month: 'মাস', all: 'সব', delivered: 'ডেলিভারড', returned: 'রিটার্ন',
    noHistory: 'কোনো ডেলিভারি পাওয়া যায়নি।', earningsSoon: 'শিগগির',
    profile: 'প্রোফাইল', riderId: 'রাইডার আইডি', vehicle: 'গাড়ি', status: 'অ্যাকাউন্ট স্ট্যাটাস', language: 'ভাষা',
    support: 'সাপোর্ট', callSupport: 'Cholvo সাপোর্টে কল', whatsappSupport: 'WhatsApp সাপোর্ট', reportProblem: 'টেকনিক্যাল সমস্যা জানান',
    supportNone: 'সাপোর্টের যোগাযোগ এখনো দেওয়া হয়নি।',
    stagingBanner: 'STAGING — শুধু টেস্ট ডেটা',
  },
};

let current = '';
try { current = localStorage.getItem('rdLang') || ''; } catch (_) { current = ''; }
if (!DICT[current]) current = '';
const listeners = new Set();

export function setLang(code) {
  if (!DICT[code]) return;
  current = code;
  try { localStorage.setItem('rdLang', code); } catch (_) {}
  listeners.forEach(f => f());
}

export function useLang() {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick(n => n + 1); listeners.add(f); return () => listeners.delete(f); }, []);
  const lang = current || 'bn';
  const t = k => (DICT[lang] && DICT[lang][k]) || DICT.en[k] || k;
  return { t, lang };
}

// New screens keep their texts in strings.js and register them here.
export function addStrings(code, obj) { if (DICT[code]) Object.assign(DICT[code], obj); }
