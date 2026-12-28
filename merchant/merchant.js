/* CHOLVO merchant page: sign up (own password) -> admin approves -> log in -> book a delivery.
   Uses the same accounts as the Merchant app: login = <mobile>@cholvo.app, merchants/{uid} exists only after approval. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  if (!window.firebase) { $('#vLoading').textContent = 'Could not load this page. Check your internet connection and refresh.'; return; }
  // A named app keeps this login separate from the admin page in the same browser.
  const app = firebase.initializeApp(CFG, 'merchant'), auth = app.auth(), db = app.firestore();
  const TS = firebase.firestore.FieldValue.serverTimestamp();
  const { charge, RATES } = window.CholvoCalc;
  const HUB = 'Point delivery: CHOLVO hub, CDA Market, Kazir Dewri Circle, Chattogram City';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const taka = n => '৳' + (+n.toFixed(2));
  const val = id => $(id).value.trim();

  // "+880 1711-111111", "০১৭..." -> 01XXXXXXXXX ('' when it is not a valid number)
  const digits = v => v.replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
  const phone = v => {
    const n = digits(v).replace(/\D/g, '').replace(/^(00)?88(?=01)/, '');
    return /^01[0-9]{9}$/.test(n) ? n : '';
  };
  const BAD_PHONE = 'Enter a valid mobile number, like 01XXXXXXXXX.';
  const login = p => p + '@cholvo.app';

  let user = null, merchant = null, state = '', signingUp = false, stopMerchant = null, stopList = null;
  let wantBook = location.hash === '#book';

  function show(id) {
    ['#vLoading', '#vAuth', '#vForgot', '#vStatus', '#vHome', '#vBook', '#vDone'].forEach(v => { $(v).hidden = v !== id; });
    window.scrollTo(0, 0);
  }
  function tab(signup) {
    $('#loginForm').hidden = signup; $('#signupForm').hidden = !signup;
    $('#tabLogin').setAttribute('aria-pressed', !signup); $('#tabSignup').setAttribute('aria-pressed', signup);
  }
  $('#tabLogin').onclick = () => tab(false); $('#tabSignup').onclick = () => tab(true);
  tab(location.hash === '#signup');
  window.addEventListener('hashchange', () => {
    if (location.hash === '#signup') tab(true);
    if (location.hash === '#book') { wantBook = true; if (state === 'ok') openBook(); }
  });

  // ---- which screen this account sees ----
  const STATUS = {
    pending: ['Waiting for approval', 'We received your sign-up. CHOLVO will check it and approve your account. This page opens by itself once that is done.', 'আপনার আবেদন পেয়েছি। Cholvo অনুমোদন দিলেই লগইন করে ডেলিভারি বুক করতে পারবেন।'],
    rejected: ['Sign-up not approved', 'CHOLVO did not approve this sign-up. Contact us if you think this is a mistake.', 'আপনার আবেদন অনুমোদন হয়নি। জানতে যোগাযোগ করুন।'],
    blocked: ['Account blocked', 'This merchant account is blocked. Contact CHOLVO to sort it out.', 'এই অ্যাকাউন্ট ব্লক করা আছে। যোগাযোগ করুন।'],
    none: ['Not a merchant yet', 'This number has a CHOLVO login but no merchant sign-up. Sign up with the same number and password.', 'এই নম্বরে মার্চেন্ট আবেদন নেই। একই নম্বর ও পাসওয়ার্ড দিয়ে সাইন আপ করুন।'],
    error: ['Could not load your account', 'Check your internet connection and try again.', 'ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।'],
  };
  function setState(s) {
    if (s === state) return;
    state = s;
    if (s !== 'ok' && stopList) { stopList(); stopList = null; }
    $('#userBar').hidden = !user;
    $('#userName').textContent = merchant ? merchant.businessName || '' : '';
    if (s === 'out') return show('#vAuth');
    if (s === 'ok') { watchList(); prefill(); return wantBook ? openBook() : show('#vHome'); }
    [$('#stTitle').textContent, $('#stText').textContent, $('#stBn').textContent] = STATUS[s];
    const a = $('#stAct'); a.hidden = !['none', 'error'].includes(s);
    a.textContent = s === 'none' ? 'Sign up as a merchant' : 'Try again';
    a.onclick = () => { if (s === 'error') return location.reload(); tab(true); auth.signOut(); };
    show('#vStatus');
  }

  function watchMerchant() {
    if (stopMerchant) stopMerchant();
    const u = user;
    stopMerchant = db.doc('merchants/' + u.uid).onSnapshot(async d => {
      if (d.exists) { merchant = d.data(); return setState(merchant.blocked === false ? 'ok' : 'blocked'); }
      merchant = null;
      let s;
      try {
        const r = await db.doc('merchantRequests/' + (u.email || '').split('@')[0]).get();
        s = !r.exists ? 'none' : r.data().status === 'rejected' ? 'rejected' : 'pending';
      } catch (e) { s = e.code === 'permission-denied' ? 'none' : 'error'; }
      if (user === u && !merchant) setState(s);
    }, () => { if (user === u) setState('error'); });
  }
  auth.onAuthStateChanged(u => {
    if (signingUp) return; // the sign-up form calls enter() itself once the request is saved
    enter(u);
  });
  function enter(u) {
    user = u; merchant = null;
    if (stopMerchant) { stopMerchant(); stopMerchant = null; }
    if (!u) return setState('out');
    state = ''; watchMerchant();
  }
  $('#logout').onclick = () => auth.signOut();

  // ---- log in ----
  const AUTH_ERR = c => ['auth/wrong-password', 'auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/user-not-found'].includes(c) ? 'Wrong mobile number or password.'
    : c === 'auth/too-many-requests' ? 'Too many attempts. Wait a few minutes and try again.'
    : c === 'auth/network-request-failed' ? 'No internet connection. Try again.'
    : c === 'auth/weak-password' ? 'Choose a stronger password.' : 'Something went wrong. Try again.';

  $('#loginForm').onsubmit = async e => {
    e.preventDefault();
    const err = $('#loginErr'), b = e.target.querySelector('button'), p = phone($('#lPhone').value);
    $('#loginOk').textContent = ''; err.textContent = p ? '' : BAD_PHONE; if (!p) return;
    b.disabled = true;
    try { await auth.signInWithEmailAndPassword(login(p), $('#lPass').value); $('#lPass').value = ''; }
    catch (x) { err.textContent = AUTH_ERR(x.code); }
    b.disabled = false;
  };

  // ---- forgot password: request here -> admin gives the OTP -> /api/reset-password checks it and changes the password ----
  // The request id is a secret kept in this browser, so the OTP works only where it was requested.
  const RKEY = 'cholvo-reset';
  let reset = null;
  try { reset = JSON.parse(localStorage.getItem(RKEY) || 'null'); } catch (_) {}
  const keepReset = r => { reset = r; try { r ? localStorage.setItem(RKEY, JSON.stringify(r)) : localStorage.removeItem(RKEY); } catch (_) {} };
  function openForgot() {
    if (reset && Date.now() - reset.at > 48 * 3600e3) keepReset(null);
    $('#askForm').hidden = !!reset; $('#otpForm').hidden = !reset;
    $('#askErr').textContent = $('#otpErr').textContent = '';
    if (reset) {
      $('#fNum').textContent = reset.phone;
      $('#fWa').href = 'https://wa.me/8801615546040?text=' + encodeURIComponent('I forgot my merchant password. Please send me the OTP. Number: ' + reset.phone);
    } else $('#fPhone').value = $('#lPhone').value;
    show('#vForgot');
  }
  $('#forgot').onclick = openForgot;
  $('#fBack').onclick = () => show('#vAuth');
  $('#fAgain').onclick = () => { const p = reset && reset.phone; keepReset(null); openForgot(); if (p) $('#fPhone').value = p; };

  $('#askForm').onsubmit = async e => {
    e.preventDefault();
    const err = $('#askErr'), b = e.target.querySelector('button'), p = phone($('#fPhone').value);
    err.textContent = p ? '' : BAD_PHONE; if (!p) return;
    b.disabled = true;
    try {
      if (!(await db.doc('phoneIndex/' + p).get()).exists) err.textContent = 'No merchant is registered with this number.';
      else {
        const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const rid = Array.from(crypto.getRandomValues(new Uint8Array(32)), n => A[n % 32]).join('');
        await db.doc('passwordResets/' + rid).set({ phone: p, status: 'pending', createdAt: TS, otp: true });
        keepReset({ rid, phone: p, at: Date.now() }); openForgot();
      }
    } catch (_) { err.textContent = 'Could not send the request. Try again.'; }
    b.disabled = false;
  };

  const RESET_ERR = {
    otp_wrong: 'Wrong OTP. Check the code and try again.',
    otp_locked: 'Too many wrong tries. Request a new OTP.',
    not_approved: 'Your OTP is not ready yet. Contact CHOLVO to get it.',
    rejected: 'CHOLVO did not accept this request. Contact us.',
    expired: 'This OTP has expired. Request a new one.', used: 'This OTP was already used. Request a new one.', not_found: 'This request no longer exists. Request a new OTP.',
    blocked: 'This merchant account is blocked. Contact CHOLVO.', no_account: 'This number has no approved merchant account.',
    weak_password: 'Choose a stronger password.',
  };
  $('#otpForm').onsubmit = async e => {
    e.preventDefault();
    const err = $('#otpErr'), b = e.target.querySelector('button.btn'), otp = digits($('#fOtp').value).replace(/\D/g, '');
    err.textContent = '';
    if (otp.length !== 6) { err.textContent = 'Enter the 6-digit OTP.'; return; }
    if ($('#fPass').value !== $('#fPass2').value) { err.textContent = 'The two passwords do not match.'; return; }
    b.disabled = true;
    try {
      const r = await fetch('/api/reset-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rid: reset.rid, otp, password: $('#fPass').value }) });
      const j = await r.json();
      if (j.ok) {
        $('#lPhone').value = reset.phone; $('#lPass').value = ''; $('#loginErr').textContent = '';
        $('#loginOk').textContent = 'Password changed. Log in with your new password.';
        e.target.reset(); keepReset(null); tab(false); show('#vAuth');
      } else err.textContent = RESET_ERR[j.code] || 'Could not change the password. Try again, or contact CHOLVO.';
    } catch (_) { err.textContent = 'Could not change the password. Check your internet connection and try again.'; }
    b.disabled = false;
  };

  // ---- sign up: create the login, then the request the admin approves ----
  $('#signupForm').onsubmit = async e => {
    e.preventDefault();
    const err = $('#signupErr'), b = e.target.querySelector('button'), p = phone($('#sPhone').value), pass = $('#sPass').value;
    const say = t => { err.textContent = t; };
    say('');
    if (!val('#sBiz') || !val('#sFirst') || !val('#sLast')) return say('Fill in your business and owner name.');
    if (!p) return say(BAD_PHONE);
    if (pass !== $('#sPass2').value) return say('The two passwords do not match.');
    b.disabled = true; signingUp = true;
    let created = null, done = null;
    try {
      if ((await db.doc('phoneIndex/' + p).get()).exists) throw { msg: 'This number is already registered. Log in instead.' };
      let u;
      try { u = created = (await auth.createUserWithEmailAndPassword(login(p), pass)).user; }
      catch (x) {
        if (x.code !== 'auth/email-already-in-use') throw x;
        // same number already has a login (customer app, or a sign-up that was interrupted): the owner proves it with that password
        try { u = (await auth.signInWithEmailAndPassword(login(p), pass)).user; }
        catch (y) {
          throw ['auth/wrong-password', 'auth/invalid-credential', 'auth/invalid-login-credentials'].includes(y.code)
            ? { msg: 'This number already has a CHOLVO account. Use the password of that account, or contact us.' } : y;
        }
      }
      const bt = db.batch();
      bt.set(db.doc('merchantRequests/' + p), {
        businessName: val('#sBiz'), ownerFirst: val('#sFirst'), ownerLast: val('#sLast'), businessType: $('#sType').value, branches: 1,
        email: val('#sEmail'), mobile: p, businessPhone: p, samePhone: true, agreed: true, status: 'pending', createdAt: TS, authUid: u.uid,
      });
      bt.set(db.doc('phoneIndex/' + p), { createdAt: TS });
      await bt.commit();
      done = u; e.target.reset();
    } catch (x) {
      if (created) await created.delete().catch(() => {}); // free the number, so the person can try again
      await auth.signOut().catch(() => {});
      say(x.msg || (String(x.code).startsWith('auth/') ? AUTH_ERR(x.code) : 'Could not save your sign-up. Try again.'));
    }
    signingUp = false; b.disabled = false;
    if (done) enter(done);
  };

  // ---- my deliveries ----
  function watchList() {
    if (stopList) stopList();
    $('#list').innerHTML = '<p class="mp-empty">Loading…</p>';
    stopList = db.collection('orders').where('merchantUid', '==', user.uid).orderBy('createdAt', 'desc').limit(30).onSnapshot(s => {
      $('#list').innerHTML = s.docs.map(d => {
        const o = d.data(), when = o.createdAt ? o.createdAt.toDate().toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
        const cls = o.status === 'Delivered' ? 'ok' : o.status === 'Cancelled' ? 'no' : '';
        const money = [o.deliveryCharge !== undefined ? 'Delivery charge ' + taka(+o.deliveryCharge) : '', o.cod ? 'COD ' + taka(+o.cod) : ''].filter(Boolean).join(', ');
        return `<article class="mp-item"><div><b>${esc(o.tn)}</b><span class="mp-st ${cls}">${esc(o.status)}</span></div>
          <p>${esc(o.customerName || o.name || '')} ${esc(o.customerPhone || '')}</p><p>${esc(o.drop || o.address || '')}</p>
          <div><small>${esc(when)}</small><small>${esc(money)}</small></div></article>`;
      }).join('') || '<p class="mp-empty">No deliveries yet. Press “Book delivery” to send your first parcel.</p>';
    }, () => { $('#list').innerHTML = '<p class="mp-empty">Could not load your deliveries. Refresh the page to try again.</p>'; });
  }

  // ---- booking ----
  const form = $('#bookForm'), radio = n => form.querySelector(`input[name=${n}]:checked`).value;
  const PICK = () => 'cholvo-pickup-' + user.uid;
  function prefill() {
    $('#pName').value = merchant.businessName || ''; $('#pPhone').value = merchant.businessPhone || merchant.phone || '';
    try { const s = JSON.parse(localStorage.getItem(PICK()) || '{}'); $('#pArea').value = s.area || ''; $('#pAddr').value = s.addr || ''; } catch (_) {}
  }
  function openBook() { wantBook = false; $('#bookErr').textContent = ''; update(); show('#vBook'); }
  $$('[data-book]').forEach(b => { b.onclick = openBook; });
  $$('[data-home]').forEach(b => { b.onclick = () => show('#vHome'); });

  // Always the website rates (pricing.js). true = inside one city, the only route for now.
  function quote() {
    const w = parseFloat($('#oWeight').value), cod = Math.max(0, +$('#oCod').value || 0);
    const ok = w >= .5 && w <= RATES.maxKg, service = radio('service'), delivery = radio('delivery');
    return { ok, w: ok ? w : .5, cod, service, delivery, del: charge(true, ok ? w : .5, service, delivery), fee: +(cod * RATES.codPercent / 100).toFixed(2) };
  }
  function update(e) {
    // express is home delivery only: whichever was chosen last wins
    if (radio('service') === 'express' && radio('delivery') === 'point') {
      const [n, v] = e && e.target.name === 'delivery' ? ['service', 'regular'] : ['delivery', 'home'];
      form.querySelector(`input[name=${n}][value=${v}]`).checked = true;
    }
    const q = quote(), point = q.delivery === 'point';
    $('#dropBox').hidden = point; $('#hubNote').hidden = !point;
    $('#dArea').disabled = $('#dAddr').disabled = point;
    $('#eHome').textContent = taka(charge(true, q.w, q.service, 'home')); $('#ePoint').textContent = taka(charge(true, q.w, 'regular', 'point'));
    $('#eReg').textContent = taka(charge(true, q.w, 'regular', q.delivery)); $('#eExp').textContent = taka(charge(true, q.w, 'express', 'home'));
    $('#total').textContent = q.ok ? taka(q.del + q.fee) : '—'; $('#rDel').textContent = q.ok ? taka(q.del) : '—';
    $('#rCodW').hidden = !q.cod; $('#rCod').textContent = taka(q.fee);
    $('#rGetW').hidden = !q.cod || !q.ok; $('#rGet').textContent = taka(Math.max(0, q.cod - q.del - q.fee));
  }
  form.addEventListener('input', e => { $('#bookErr').textContent = ''; update(e); }); form.addEventListener('change', update);

  const newTn = () => {
    const t = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = 'CHV-';
    crypto.getRandomValues(new Uint8Array(6)).forEach(n => { s += t[n % t.length]; });
    return s;
  };
  form.onsubmit = async e => {
    e.preventDefault();
    const err = $('#bookErr'), b = form.querySelector('button.btn'), q = quote(), pp = phone($('#pPhone').value), cp = phone($('#cPhone').value);
    const say = (t, id) => { err.textContent = t; if (id) $(id).focus(); };
    say('');
    const blank = ['#pName', '#pArea', '#pAddr', '#cName', '#oProduct', ...(q.delivery === 'home' ? ['#dArea', '#dAddr'] : [])].find(i => !val(i));
    if (blank) return say('Fill in every required box.', blank);
    if (!pp) return say('Pickup phone: ' + BAD_PHONE, '#pPhone');
    if (!cp) return say('Customer phone: ' + BAD_PHONE, '#cPhone');
    if (!q.ok) return say('Enter a weight between 0.5 kg and 600 kg.', '#oWeight');
    b.disabled = true;
    const tn = newTn(), pCity = $('#pCity').value, dCity = $('#dCity').value, d = new Date();
    try {
      const bt = db.batch();
      bt.set(db.doc('orders/' + tn), {
        tn, type: 'book', status: 'Order Received', merchantUid: user.uid, createdAt: TS,
        vendor: val('#pName'), phone: pp, pickup: `${val('#pAddr')}, ${val('#pArea')}, ${pCity}`,
        customerName: val('#cName'), customerPhone: cp, drop: q.delivery === 'point' ? HUB : `${val('#dAddr')}, ${val('#dArea')}, ${dCity}`,
        product: val('#oProduct'), ptype: $('#oType').value, cod: q.cod, note: val('#oNote'), later: $('#oLater').value,
        date: [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'),
        pickupCity: pCity, dropCity: dCity, weight: q.w, service: q.service, delivery: q.delivery, deliveryCharge: q.del, codFee: q.fee,
      });
      bt.set(db.doc('tracking/' + tn), { status: 'Order Received', updatedAt: TS });
      await bt.commit();
      try { localStorage.setItem(PICK(), JSON.stringify({ area: val('#pArea'), addr: val('#pAddr') })); } catch (_) {}
      $('#doneTn').textContent = tn;
      $('#doneTxt').textContent = `Delivery charge ${taka(q.del)}${q.cod ? `, COD charge ${taka(q.fee)}` : ''}. Share the tracking number with your customer.`;
      form.reset(); prefill(); update(); show('#vDone');
    } catch (x) { say(x.code === 'permission-denied' ? 'Booking was not allowed. Contact CHOLVO.' : 'Could not book. Check your internet connection and try again.'); }
    b.disabled = false;
  };
})();
