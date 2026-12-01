import { addStrings } from './i18n.js';

addStrings('en', {
  welcomeBack: 'Welcome back', loginHint: 'Sign in with your registered phone number',
  newHere: 'New to Cholvo?', showPw: 'Show password', hidePw: 'Hide password',
  // diagnostics
  diagnostics: 'Diagnostics', diagSub: 'Check that your phone is ready to receive orders. Tap Check — each tap tests the next item.',
  diagRun: 'Check', diagRunAgain: 'Check again', diagFixAll: 'Re-check problems', diagBack: 'Back', diagAllOk: 'Everything is working. You are ready for orders!', diagIssues: 'Some items need your attention. Fix them, then check again.',
  diagChecking: 'Checking…', diagNative: 'Only available in the installed Cholvo Rider app.', diagOpen: 'Open settings', diagRetry: 'Re-check', diagYes: 'Yes, I heard it', diagNo: 'No sound', diagDone: 'I enabled it', diagOpenSettingsFirst: 'Open settings',
  'd.internet': 'Internet connection', 'd.background': 'Run in background (always)', 'd.autostart': 'Auto start', 'd.battery': 'Battery optimisation',
  'd.location': 'Current location', 'd.token': 'Notification link (refresh)', 'd.notif': 'New order notification', 'd.sound': 'Order alert sound',
  'd.time': 'Device date & time', 'd.live': 'Live location sharing',
  'dm.internet.ok': 'Connected to Cholvo.', 'dm.internet.fail': 'No internet. Turn on mobile data or Wi-Fi.',
  'dm.bg.ok': 'The app may run in the background.', 'dm.bg.fail': 'Background use is restricted for this app. Allow it in app settings (Battery → Unrestricted).',
  'dm.auto.ok': 'Auto start is on.', 'dm.auto.na': 'Not needed on this phone.', 'dm.auto.ask': 'This phone can stop the app when it is closed. Open settings, allow Cholvo Rider to auto start, then tap "I enabled it".',
  'dm.bat.ok': 'Battery optimisation is off for Cholvo Rider.', 'dm.bat.fail': 'Battery saver may stop the app. Choose "Allow" / "Don\'t optimise".',
  'dm.loc.ok': 'Location works. Accuracy', 'dm.loc.weak': 'Location works but is not very accurate. Go outside or turn on high-accuracy GPS. Accuracy', 'dm.loc.denied': 'Location permission is off. Allow it in app settings.', 'dm.loc.off': 'Phone location (GPS) is switched off.', 'dm.loc.fail': 'Could not get your location. Check GPS and try again.',
  'dm.loc.bg': 'Tip: set location permission to "Allow all the time" so tracking continues when the screen is off.',
  'dm.token.ok': 'Notification link refreshed and saved.', 'dm.token.fail': 'Could not refresh the notification link. Check internet and notification permission, then try again.', 'dm.token.web': 'Push needs the installed app.',
  'dm.notif.ok': 'A test alert was sent to your phone. You should see it on top of the screen.', 'dm.notif.off': 'Notifications are blocked for Cholvo Rider. Turn them on.', 'dm.notif.low': 'The "New orders" alert channel is not set to pop up. Set it to Urgent / Make sound and pop on screen.', 'dm.notif.nochan': 'Order alert channel is missing. Close and reopen the app, then check again.',
  'dm.sound.ask': 'Playing the new-order sound now. Did you hear it?', 'dm.sound.ok': 'Order sound works.', 'dm.sound.fail': 'No sound heard. Turn up the volume and check silent / Do Not Disturb mode.',
  'dm.sound.silent': 'Phone is on silent or the notification volume is 0.', 'dm.sound.dnd': 'Do Not Disturb is on and may mute order alerts.',
  'dm.time.ok': 'Date & time are correct.', 'dm.time.bad': 'Your phone clock is wrong. Turn on automatic date & time.', 'dm.time.auto': 'Turn on "Automatic date & time" so order timers stay correct.',
  'dm.live.ok': 'Your live location reached Cholvo.', 'dm.live.offline': 'Location reached Cholvo, but you are OFFLINE. Go online to be tracked and to receive orders.', 'dm.live.fail': 'Could not send your location to Cholvo.', 'dm.live.nopos': 'Check "Current location" first.',
  // popup
  newRequest: 'New delivery request', pickupAddr: 'Pickup address', deliveryAddr: 'Delivery address', deliveryCharge: 'Delivery charge', accept: 'ACCEPT', decline: 'DECLINE',
  secLeft: 'sec left', autoDeclined: 'Request timed out and was declined.', respondFail: 'Could not send your answer. Check internet and try again.',
});

addStrings('bn', {
  welcomeBack: 'স্বাগতম', loginHint: 'নিবন্ধিত ফোন নম্বর দিয়ে লগইন করুন',
  newHere: 'Cholvo-তে নতুন?', showPw: 'পাসওয়ার্ড দেখুন', hidePw: 'পাসওয়ার্ড লুকান',
  diagnostics: 'ডায়াগনস্টিক্স', diagSub: 'আপনার ফোন অর্ডার পাওয়ার জন্য ঠিক আছে কিনা দেখুন। "চেক" চাপুন — প্রতিবার চাপলে পরের বিষয়টি পরীক্ষা হবে।',
  diagRun: 'চেক', diagRunAgain: 'আবার চেক', diagFixAll: 'সমস্যাগুলো আবার চেক', diagBack: 'ফিরে যান', diagAllOk: 'সব ঠিক আছে। অর্ডার নেওয়ার জন্য আপনি প্রস্তুত!', diagIssues: 'কিছু বিষয় ঠিক করা দরকার। ঠিক করে আবার চেক করুন।',
  diagChecking: 'চেক হচ্ছে…', diagNative: 'শুধু ইনস্টল করা Cholvo Rider অ্যাপে পাওয়া যাবে।', diagOpen: 'সেটিংস খুলুন', diagRetry: 'আবার চেক', diagYes: 'হ্যাঁ, শুনেছি', diagNo: 'শব্দ নেই', diagDone: 'চালু করেছি', diagOpenSettingsFirst: 'সেটিংস খুলুন',
  'd.internet': 'ইন্টারনেট সংযোগ', 'd.background': 'ব্যাকগ্রাউন্ডে সবসময় চালু', 'd.autostart': 'অটো স্টার্ট', 'd.battery': 'ব্যাটারি অপটিমাইজ',
  'd.location': 'বর্তমান লোকেশন', 'd.token': 'নোটিফিকেশন লিংক (রিফ্রেশ)', 'd.notif': 'নতুন অর্ডার নোটিফিকেশন', 'd.sound': 'অর্ডার অ্যালার্ট সাউন্ড',
  'd.time': 'ফোনের তারিখ ও সময়', 'd.live': 'লাইভ লোকেশন শেয়ার',
  'dm.internet.ok': 'Cholvo-র সাথে সংযুক্ত।', 'dm.internet.fail': 'ইন্টারনেট নেই। মোবাইল ডেটা বা Wi-Fi চালু করুন।',
  'dm.bg.ok': 'অ্যাপ ব্যাকগ্রাউন্ডে চলতে পারবে।', 'dm.bg.fail': 'এই অ্যাপের ব্যাকগ্রাউন্ড ব্যবহার বন্ধ করা আছে। অ্যাপ সেটিংসে (ব্যাটারি → Unrestricted) অনুমতি দিন।',
  'dm.auto.ok': 'অটো স্টার্ট চালু আছে।', 'dm.auto.na': 'এই ফোনে দরকার নেই।', 'dm.auto.ask': 'এই ফোন অ্যাপ বন্ধ করলে সেটি থামিয়ে দিতে পারে। সেটিংস খুলে Cholvo Rider-কে অটো স্টার্টের অনুমতি দিন, তারপর "চালু করেছি" চাপুন।',
  'dm.bat.ok': 'Cholvo Rider-এর জন্য ব্যাটারি অপটিমাইজ বন্ধ আছে।', 'dm.bat.fail': 'ব্যাটারি সেভার অ্যাপ থামিয়ে দিতে পারে। "Allow" / "অপটিমাইজ করবেন না" বেছে নিন।',
  'dm.loc.ok': 'লোকেশন ঠিকভাবে কাজ করছে। নির্ভুলতা', 'dm.loc.weak': 'লোকেশন কাজ করছে কিন্তু নির্ভুলতা কম। খোলা জায়গায় যান বা হাই-অ্যাকুরেসি GPS চালু করুন। নির্ভুলতা', 'dm.loc.denied': 'লোকেশনের অনুমতি বন্ধ। অ্যাপ সেটিংসে অনুমতি দিন।', 'dm.loc.off': 'ফোনের লোকেশন (GPS) বন্ধ আছে।', 'dm.loc.fail': 'আপনার লোকেশন পাওয়া যায়নি। GPS দেখে আবার চেষ্টা করুন।',
  'dm.loc.bg': 'টিপ: লোকেশন অনুমতি "সবসময় অনুমতি দিন" করুন, যাতে স্ক্রিন বন্ধ থাকলেও ট্র্যাকিং চলে।',
  'dm.token.ok': 'নোটিফিকেশন লিংক রিফ্রেশ হয়ে সেভ হয়েছে।', 'dm.token.fail': 'নোটিফিকেশন লিংক রিফ্রেশ হয়নি। ইন্টারনেট ও নোটিফিকেশন অনুমতি দেখে আবার চেষ্টা করুন।', 'dm.token.web': 'পুশ নোটিফিকেশনের জন্য ইনস্টল করা অ্যাপ লাগবে।',
  'dm.notif.ok': 'আপনার ফোনে একটি টেস্ট অ্যালার্ট পাঠানো হয়েছে। স্ক্রিনের ওপরে দেখতে পাওয়ার কথা।', 'dm.notif.off': 'Cholvo Rider-এর নোটিফিকেশন বন্ধ আছে। চালু করুন।', 'dm.notif.low': '"New orders" অ্যালার্ট চ্যানেল স্ক্রিনে পপ-আপ হওয়ার মতো সেট নেই। Urgent / শব্দ ও পপ-আপ সেট করুন।', 'dm.notif.nochan': 'অর্ডার অ্যালার্ট চ্যানেল নেই। অ্যাপ বন্ধ করে আবার খুলে চেক করুন।',
  'dm.sound.ask': 'এখন নতুন অর্ডারের সাউন্ড বাজছে। শুনতে পেয়েছেন?', 'dm.sound.ok': 'অর্ডার সাউন্ড ঠিক আছে।', 'dm.sound.fail': 'শব্দ শোনা যায়নি। ভলিউম বাড়ান এবং সাইলেন্ট / Do Not Disturb দেখুন।',
  'dm.sound.silent': 'ফোন সাইলেন্টে আছে বা নোটিফিকেশন ভলিউম ০।', 'dm.sound.dnd': 'Do Not Disturb চালু আছে, অর্ডার অ্যালার্ট মিউট হতে পারে।',
  'dm.time.ok': 'তারিখ ও সময় ঠিক আছে।', 'dm.time.bad': 'আপনার ফোনের ঘড়ি ভুল। অটোমেটিক তারিখ ও সময় চালু করুন।', 'dm.time.auto': 'অর্ডারের টাইমার ঠিক রাখতে "Automatic date & time" চালু করুন।',
  'dm.live.ok': 'আপনার লাইভ লোকেশন Cholvo-তে পৌঁছেছে।', 'dm.live.offline': 'লোকেশন Cholvo-তে পৌঁছেছে, কিন্তু আপনি OFFLINE। ট্র্যাকিং ও অর্ডার পেতে অনলাইন হোন।', 'dm.live.fail': 'আপনার লোকেশন Cholvo-তে পাঠানো যায়নি।', 'dm.live.nopos': 'আগে "বর্তমান লোকেশন" চেক করুন।',
  newRequest: 'নতুন ডেলিভারি অনুরোধ', pickupAddr: 'পিকআপ ঠিকানা', deliveryAddr: 'ডেলিভারি ঠিকানা', deliveryCharge: 'ডেলিভারি চার্জ', accept: 'গ্রহণ করুন', decline: 'বাতিল করুন',
  secLeft: 'সেকেন্ড বাকি', autoDeclined: 'সময় শেষ, অনুরোধটি বাতিল হয়েছে।', respondFail: 'উত্তর পাঠানো যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।',
});

// Diagnostics v2 (timeline screen)
addStrings('en', {
  diagIntroTitle: 'Not getting requests? We may help.', diagIntroText: 'We will try to find device-specific problems and will suggest how to solve them.',
  diagChecked: 'Checked', diagFinish: 'Finish & go to Status',
  'dd.internet': 'Turn on mobile data or Wi-Fi. You need internet to get orders and share your location.',
  'dd.background': 'Tap below, then choose Allow / Set now. This keeps your location updating while you are on shift.',
  'dd.autostart': 'Some phones (Xiaomi, Oppo, Realme, Vivo, Infinix…) close apps when you leave them. We will check if your phone needs this step.',
  'dd.battery': 'Battery saver can stop the app. Let Cholvo Rider run without battery limits.',
  'dd.location': 'Keep Location on. We will confirm your current GPS position.',
  'dd.notif': 'Allow notifications for Cholvo Rider, then we send a test alert. Keep the "New orders" channel on.',
  'dd.sound': 'We will play the real new-order sound. Turn Do Not Disturb off and raise the volume.',
  'dd.time': 'Turn on Automatic date & time so your shift and orders stay correct.',
  'dd.live': 'While on shift, Cholvo Rider must keep sharing your location. This checks that tracking is running.',
  lastSuccess: 'Last success:', agoNever: 'never', agoNow: 'just now', agoMin: '{n} minutes ago', agoHour: '{n} hours ago', agoDay: '{n} days ago',
  'b.internet': 'Check internet', 'b.background': 'Check background use', 'b.autostart': 'Check auto start', 'b.battery': 'Check battery', 'b.location': 'Check my location',
  'b.token': 'Refresh notification link', 'b.notif': 'Allow & test notification', 'b.sound': 'Play order sound', 'b.time': 'Check date & time', 'b.live': 'Check location sharing',
  locAsk: 'Is this your current location?', locOk: 'Okay', locCancel: 'Cancel', locNotSure: 'Location not confirmed. Check GPS and check again.',
  oem1: '1. Settings → Apps → Auto-start → allow Cholvo Rider', oem2: '2. Battery → App battery management → Don\'t optimize',
});
addStrings('bn', {
  diagIntroTitle: 'অর্ডার পাচ্ছেন না? আমরা সাহায্য করতে পারি।', diagIntroText: 'আমরা আপনার ফোনের সমস্যা খুঁজে বের করার চেষ্টা করব এবং কীভাবে ঠিক করবেন তা বলে দেব।',
  diagChecked: 'চেক হয়েছে', diagFinish: 'শেষ করুন ও স্ট্যাটাসে যান',
  'dd.internet': 'মোবাইল ডেটা বা Wi-Fi চালু করুন। অর্ডার পেতে ও লোকেশন পাঠাতে ইন্টারনেট লাগবে।',
  'dd.background': 'নিচের বাটনে চাপুন, তারপর Allow / Set now বেছে নিন। এতে শিফটের সময় আপনার লোকেশন আপডেট হতে থাকবে।',
  'dd.autostart': 'কিছু ফোন (Xiaomi, Oppo, Realme, Vivo, Infinix…) অ্যাপ থেকে বের হলে সেটি বন্ধ করে দেয়। আপনার ফোনে এই ধাপ লাগবে কিনা আমরা দেখব।',
  'dd.battery': 'ব্যাটারি সেভার অ্যাপ বন্ধ করে দিতে পারে। Cholvo Rider-কে ব্যাটারি সীমা ছাড়া চলতে দিন।',
  'dd.location': 'লোকেশন চালু রাখুন। আপনার বর্তমান GPS অবস্থান আমরা নিশ্চিত করব।',
  'dd.notif': 'Cholvo Rider-এর নোটিফিকেশন অনুমতি দিন, তারপর আমরা একটি টেস্ট অ্যালার্ট পাঠাব। \"New orders\" চ্যানেল চালু রাখুন।',
  'dd.sound': 'আমরা আসল নতুন-অর্ডারের সাউন্ড বাজাব। Do Not Disturb বন্ধ করুন ও ভলিউম বাড়ান।',
  'dd.time': 'অটোমেটিক তারিখ ও সময় চালু করুন, যাতে শিফট ও অর্ডার ঠিক থাকে।',
  'dd.live': 'শিফটের সময় Cholvo Rider-কে লোকেশন শেয়ার করতেই হবে। এটি দেখে ট্র্যাকিং চালু আছে কিনা।',
  lastSuccess: 'সর্বশেষ সফল:', agoNever: 'কখনো না', agoNow: 'এইমাত্র', agoMin: '{n} মিনিট আগে', agoHour: '{n} ঘণ্টা আগে', agoDay: '{n} দিন আগে',
  'b.internet': 'ইন্টারনেট চেক', 'b.background': 'ব্যাকগ্রাউন্ড চেক', 'b.autostart': 'অটো স্টার্ট চেক', 'b.battery': 'ব্যাটারি চেক', 'b.location': 'আমার লোকেশন চেক',
  'b.token': 'নোটিফিকেশন লিংক রিফ্রেশ', 'b.notif': 'অনুমতি দিন ও টেস্ট নোটিফিকেশন', 'b.sound': 'অর্ডার সাউন্ড বাজান', 'b.time': 'তারিখ ও সময় চেক', 'b.live': 'লোকেশন শেয়ার চেক',
  locAsk: 'এটাই কি আপনার বর্তমান লোকেশন?', locOk: 'ঠিক আছে', locCancel: 'বাতিল', locNotSure: 'লোকেশন নিশ্চিত হয়নি। GPS দেখে আবার চেক করুন।',
  oem1: '১. Settings → Apps → Auto-start → Cholvo Rider চালু করুন', oem2: '২. Battery → App battery management → Don\'t optimize',
});

addStrings('en', { 'dm.sound.heard': 'The app heard the order sound. It works.', 'dm.sound.askagain': 'The app could not clearly hear the sound. Did you hear it? (Tap ▶ to play again.)' });
addStrings('bn', { 'dm.sound.heard': 'অ্যাপ নিজে অর্ডার সাউন্ড শুনতে পেয়েছে। ঠিক আছে।', 'dm.sound.askagain': 'অ্যাপ সাউন্ডটা পরিষ্কার শুনতে পায়নি। আপনি শুনেছেন? (আবার বাজাতে ▶ চাপুন।)' });
