import { useCallback, useState } from 'react';

// Bengali / English text for the redesigned screens. Screens not listed here stay in Bengali for now.
const D = {
  bn: {
    'nav.home': 'হোম', 'nav.orders': 'অর্ডার', 'nav.book': 'বুক', 'nav.track': 'ট্র্যাক', 'nav.profile': 'প্রোফাইল',
    'greet': 'আসসালামু আলাইকুম!', 'greet.sub': 'আপনার সব delivery booking একদম সহজ এখন',
    'wallet': 'ওয়ালেট ব্যালেন্স', 'addMoney': 'Add Money', 'today': 'আজকের অর্ডার',
    'qa.store': 'স্টোর তথ্য', 'qa.schedule': 'শিডিউল', 'qa.support': 'সাপোর্ট', 'qa.more': 'আরও',
    'food': 'কাস্টমার ফুড অর্ডার', 'food.new': 'টি নতুন কাস্টমার অর্ডার!', 'food.newSub': 'এখনই গ্রহণ বা বাতিল করুন', 'food.sub': 'Cholvo কাস্টমার অ্যাপ থেকে আসা অর্ডার',
    'shop': 'কাস্টমার প্রোডাক্ট অর্ডার',
    'book': 'ডেলিভারি বুক করুন', 'book.sub': 'আপনার ডেলিভারি বুকিং দিন', 'book.quick': 'দ্রুত ও সহজ', 'book.popular': 'সবচেয়ে জনপ্রিয়',
    'book.photo': 'ছবি আপলোড', 'book.photoSub': 'ছবি তুলে বুক করুন', 'book.voice': 'Voice দিয়ে বুক', 'book.voiceSub': 'কথা বলে বুক করুন', 'or': 'অথবা',
    'manual': 'ম্যানুয়াল এন্ট্রি', 'manual.sub': 'ঠিকানা ও বিস্তারিত লিখে বুক করুন',
    'recent': 'সাম্প্রতিক অর্ডার', 'seeAll': 'সব দেখুন', 'recent.empty': 'এখনো কোনো অর্ডার নেই',
    'more.title': 'আরও অপশন', 'more.menu': 'মেনু সাজান', 'more.product': 'প্রোডাক্ট যোগ করুন', 'more.notif': 'নোটিফিকেশন', 'more.lang': 'ভাষা', 'more.logout': 'Log out',
    'sup.title': 'হেল্প ও সাপোর্ট', 'sup.text': 'লাইভ চ্যাট সাপোর্ট খুব শীঘ্রই আসছে। এখন Cholvo অফিসে যোগাযোগ করুন।',
    'add.title': 'ওয়ালেটে টাকা যোগ করুন', 'add.text': 'অনলাইন Add Money এখনো চালু হয়নি। টাকা যোগ করতে Cholvo সাপোর্টে যোগাযোগ করুন।',
    'close': 'ঠিক আছে', 'lang.name': 'বাংলা'
  },
  en: {
    'nav.home': 'Home', 'nav.orders': 'Orders', 'nav.book': 'Book', 'nav.track': 'Track', 'nav.profile': 'Profile',
    'greet': 'Assalamu Alaikum!', 'greet.sub': 'All your delivery bookings, made simple',
    'wallet': 'Wallet Balance', 'addMoney': 'Add Money', 'today': "Today's Orders",
    'qa.store': 'Store Info', 'qa.schedule': 'Schedule', 'qa.support': 'Support', 'qa.more': 'More',
    'food': 'Customer Food Orders', 'food.new': ' new customer order(s)!', 'food.newSub': 'Accept or reject now', 'food.sub': 'Orders from the Cholvo Customer App',
    'shop': 'Customer Product Orders',
    'book': 'Book a Delivery', 'book.sub': 'Book your delivery', 'book.quick': 'Quick & Easy', 'book.popular': 'Most Popular',
    'book.photo': 'Photo Upload', 'book.photoSub': 'Take a photo to book', 'book.voice': 'Book by Voice', 'book.voiceSub': 'Speak to book', 'or': 'OR',
    'manual': 'Manual Entry', 'manual.sub': 'Book with address & details',
    'recent': 'Recent Orders', 'seeAll': 'See All', 'recent.empty': 'No orders yet',
    'more.title': 'More options', 'more.menu': 'Manage menu', 'more.product': 'Manage products', 'more.notif': 'Notifications', 'more.lang': 'Language', 'more.logout': 'Log out',
    'sup.title': 'Help & Support', 'sup.text': 'Live chat support is coming very soon. For now, please contact the Cholvo office.',
    'add.title': 'Add money to wallet', 'add.text': 'Online Add Money is not available yet. Please contact Cholvo support to top up.',
    'close': 'OK', 'lang.name': 'English'
  }
};

const KEY = 'cvLang';
const read = () => { try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'bn'; } catch (_) { return 'bn'; } };

export function useLang() {
  const [lang, set] = useState(read);
  const setLang = useCallback(l => { set(l); try { localStorage.setItem(KEY, l); } catch (_) {} }, []);
  const t = useCallback(k => (D[lang] && D[lang][k]) || D.bn[k] || k, [lang]);
  return { lang, setLang, t };
}
