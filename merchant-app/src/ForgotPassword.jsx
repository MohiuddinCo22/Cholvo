import React, { useEffect, useState } from 'react';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, IS_STAGING } from './firebase.js';
import { notifyAdmin } from './Register.jsx';
import { AuthShell, Field, Icon, Spinner } from './ui.jsx';

// The password itself is changed by a Cholvo server function, and only after the admin approved the request.
const RESET_API = (IS_STAGING ? 'https://dev-rider-management.cholvo.pages.dev' : 'https://cholvo.pages.dev') + '/api/reset-password';
const PH = /^01[0-9]{9}$/;
const KEY = 'cvReset';
const VALID_MS = 24 * 60 * 60 * 1000; // the admin's approval is valid for 24 hours

const newRid = () => { const c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'; let r = ''; crypto.getRandomValues(new Uint8Array(32)).forEach(n => r += c[n % c.length]); return r; };
const saved = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && /^[A-Za-z0-9]{32}$/.test(v.rid) ? v : null; } catch (_) { return null; } };
const store = v => { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch (_) {} };
const API_ERR = {
  weak_password: 'পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে।',
  expired: 'অনুমোদনের সময় (২৪ ঘণ্টা) শেষ হয়ে গেছে। নতুন অনুরোধ পাঠান।',
  used: 'এই অনুরোধ দিয়ে আগেই পাসওয়ার্ড বদলানো হয়েছে।',
  rejected: 'অ্যাডমিন এই অনুরোধ বাতিল করেছেন।',
  not_approved: 'অ্যাডমিন এখনো অনুমোদন দেননি।',
  blocked: 'এই account ব্লক করা আছে। সাপোর্টে যোগাযোগ করুন।',
  no_account: 'এই নম্বরে কোনো merchant account পাওয়া যায়নি।',
  not_found: 'অনুরোধটি পাওয়া যায়নি। নতুন অনুরোধ পাঠান।',
};

const Shell = ({ children, title, sub, onBack }) => <AuthShell title={title} sub={sub} onBack={onBack}>{children}</AuthShell>;

export default function ForgotPassword({ onBack }) {
  const [req, setReq] = useState(saved);            // { rid, phone } once a request was sent from this phone
  const [phone, setPhone] = useState(req?.phone || '');
  const [data, setData] = useState(undefined);      // live passwordResets doc (undefined = loading, null = missing)
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(false);

  // follow the request live, so the form appears as soon as the admin approves
  useEffect(() => {
    if (!req) { setData(undefined); return; }
    return onSnapshot(doc(db, 'passwordResets', req.rid), s => setData(s.exists() ? s.data() : null), () => setData(null));
  }, [req?.rid]);

  function restart() { store(null); setReq(null); setData(undefined); setPw(''); setPw2(''); setError(''); }

  async function send(e) {
    e.preventDefault(); setError('');
    const p = phone.trim();
    if (!PH.test(p)) return setError('মোবাইল নম্বর সঠিক লিখুন (01XXXXXXXXX)।');
    try { const t = +localStorage.getItem('cvt2') || 0; if (Date.now() - t < 30000) return setError('একটু অপেক্ষা করে আবার পাঠান।'); } catch (_) {}
    setBusy(true);
    try {
      // the registration form already lets guests check whether a number exists (phoneIndex), so no new data is exposed
      if (!(await getDoc(doc(db, 'phoneIndex', p))).exists()) { setError('এই নম্বর দিয়ে কোনো Merchant account নেই। আগে Register করুন।'); setBusy(false); return; }
      const rid = newRid();
      await setDoc(doc(db, 'passwordResets', rid), { phone: p, status: 'pending', createdAt: serverTimestamp() });
      try { localStorage.setItem('cvt2', Date.now()); } catch (_) {}
      notifyAdmin('password reset request\nmobile: ' + p);
      const v = { rid, phone: p }; store(v); setData(undefined); setReq(v);
    } catch (_) { setError('অনুরোধ পাঠানো যায়নি। ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন।'); }
    setBusy(false);
  }

  async function change(e) {
    e.preventDefault(); setError('');
    if (pw.length < 6) return setError('পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে।');
    if (pw !== pw2) return setError('নতুন পাসওয়ার্ড ও Confirm পাসওয়ার্ড মিলছে না।');
    setBusy(true);
    try {
      const r = await fetch(RESET_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rid: req.rid, password: pw }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) { store(null); setDone(true); }
      else setError((API_ERR[j.code] || (/^(no_secret|secret_)/.test(j.code || '') ? 'এই সুবিধা এখনো চালু হয়নি। Cholvo সাপোর্টে যোগাযোগ করুন।' : 'পাসওয়ার্ড বদলানো যায়নি। একটু পরে আবার চেষ্টা করুন।')) + (j.code ? ' (' + j.code + ')' : ' (' + r.status + ')'));
    } catch (_) { setError('ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'); }
    setBusy(false);
  }

  if (done) return <Shell title="পাসওয়ার্ড বদলানো হয়েছে" sub="এখন নতুন পাসওয়ার্ড দিয়ে Login করুন।">
    <div className="doneBox"><span className="okRing big"><Icon n="check" size={34} sw={3} /></span></div>
    <button type="button" className="btnPrimary" onClick={onBack}>Login পাতায় যান</button></Shell>;

  // 1) no request yet: ask for the phone number
  if (!req) return <Shell onBack={onBack} title="পাসওয়ার্ড ভুলে গেছেন?" sub="আপনার মোবাইল নম্বর দিন। Cholvo অ্যাডমিন অনুমোদন দিলে আপনি নতুন পাসওয়ার্ড সেট করতে পারবেন।">
    <form onSubmit={send} className="authForm">
      <Field label="মোবাইল নম্বর" icon="phone"><input type="tel" inputMode="numeric" placeholder="01XXXXXXXXX" value={phone} onChange={e => setPhone(e.target.value)} required /></Field>
      {error && <div className="err" role="alert"><Icon n="alert" size={16} />{error}</div>}
      <button className="btnPrimary" disabled={busy}>{busy ? <><Spinner />পাঠানো হচ্ছে…</> : 'অ্যাডমিনের অনুমোদন চান'}</button>
    </form>
    <button type="button" className="linkBtn" onClick={onBack}>Login এ ফিরুন</button></Shell>;

  if (data === undefined) return <Shell onBack={onBack} title="লোড হচ্ছে…"><div className="skelStack"><div className="skel" style={{ height: 56, borderRadius: 16 }} /><div className="skel" style={{ height: 56, borderRadius: 16 }} /></div></Shell>;

  const status = data?.status;
  const decided = data?.decidedAt?.toMillis ? data.decidedAt.toMillis() : 0;
  const expired = status === 'approved' && decided && Date.now() - decided > VALID_MS;

  // 2) waiting for the admin
  if (status === 'pending') return <Shell onBack={onBack} title="অনুমোদনের অপেক্ষায়" sub={'আপনার অনুরোধ (' + req.phone + ') Cholvo অ্যাডমিনের কাছে পাঠানো হয়েছে। অনুমোদন পেলে এই পাতাতেই নতুন পাসওয়ার্ড দেওয়ার ঘর আসবে। অ্যাপ বন্ধ করলেও অনুরোধ থাকবে।'}>
    <div className="waitBox"><span className="waitRing"><Icon n="hourglass" size={30} /></span><b>অ্যাডমিনের উত্তরের অপেক্ষা…</b></div>
    <button type="button" className="btnSoft" onClick={restart}>অন্য নম্বর দিয়ে চেষ্টা করুন</button>
    <button type="button" className="linkBtn" onClick={onBack}>Login এ ফিরুন</button></Shell>;

  // 3) approved: choose the new password
  if (status === 'approved' && !expired) return <Shell onBack={onBack} title="নতুন পাসওয়ার্ড দিন" sub={'অ্যাডমিন অনুমোদন দিয়েছেন (' + req.phone + ')'}>
    <form onSubmit={change} className="authForm">
      <Field label="নতুন পাসওয়ার্ড" icon="lock" hint="কমপক্ষে ৬ অক্ষর"><input type="password" autoComplete="new-password" minLength="6" placeholder="নতুন পাসওয়ার্ড" value={pw} onChange={e => setPw(e.target.value)} required /></Field>
      <Field label="পাসওয়ার্ড আবার লিখুন" icon="lock"><input type="password" autoComplete="new-password" minLength="6" placeholder="Confirm পাসওয়ার্ড" value={pw2} onChange={e => setPw2(e.target.value)} required /></Field>
      {error && <div className="err" role="alert"><Icon n="alert" size={16} />{error}</div>}
      <button className="btnPrimary" disabled={busy}>{busy ? <><Spinner />অপেক্ষা করুন…</> : 'পাসওয়ার্ড সেভ করুন'}</button>
    </form>
    <button type="button" className="linkBtn" onClick={onBack}>Login এ ফিরুন</button></Shell>;

  // 4) rejected / expired / already used / missing
  const msg = status === 'rejected' ? 'অ্যাডমিন এই অনুরোধ অনুমোদন করেননি। প্রয়োজনে Cholvo সাপোর্টে যোগাযোগ করুন।'
    : expired ? 'অনুমোদনের সময় (২৪ ঘণ্টা) শেষ হয়ে গেছে। আবার অনুরোধ পাঠান।'
    : status === 'used' ? 'এই অনুরোধ দিয়ে পাসওয়ার্ড আগেই বদলানো হয়েছে। নতুন পাসওয়ার্ড দিয়ে Login করুন।'
    : 'অনুরোধটি পাওয়া যায়নি। আবার পাঠান।';
  return <Shell onBack={onBack} title="অনুরোধ শেষ" sub={msg}>
    {status === 'used' ? <button type="button" className="btnPrimary" onClick={() => { restart(); onBack(); }}>Login পাতায় যান</button> : <button type="button" className="btnPrimary" onClick={restart}>নতুন অনুরোধ পাঠান</button>}
    <button type="button" className="linkBtn" onClick={onBack}>Login এ ফিরুন</button></Shell>;
}
