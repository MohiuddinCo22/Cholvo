import React, { useState } from 'react';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, IS_STAGING } from './firebase.js';
import AGREEMENT from './agreement.js';
import { AuthShell, Field, Icon, Sheet, Spinner } from './ui.jsx';

// Same admin e-mail alert the website sends (public EmailJS keys, as on the website). Never in staging; failures are ignored.
const MAIL = { service_id: 'service_4jw0dqu', template_id: 'template_i8c3cf4', user_id: 'r2rf4UWIT_uK8DB96' };
export function notifyAdmin(summary) {
  if (IS_STAGING) return;
  fetch('https://api.emailjs.com/api/v1.0/email/send', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...MAIL, template_params: { type: 'merchant registration request', tracking: '-', summary } }) }).catch(() => {});
}
const cool = () => { try { const t = +localStorage.getItem('cvt') || 0; if (Date.now() - t < 30000) return true; localStorage.setItem('cvt', Date.now()); } catch (_) {} return false; };
const PH = /^01[0-9]{9}$/;

export default function Register({ onBack }) {
  const [f, setF] = useState({ businessName: '', ownerFirst: '', ownerLast: '', businessType: '', branches: '1', email: '', mobile: '', businessPhone: '', website: '' });
  const [same, setSame] = useState(true), [agreed, setAgreed] = useState(false), [showAgree, setShowAgree] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(false), [dup, setDup] = useState(false);
  const DUP_MSG = 'Already existing: এই মোবাইল নম্বর দিয়ে আগে থেকেই রেজিস্ট্রেশন করা আছে। Login করুন অথবা Cholvo সাপোর্টে যোগাযোগ করুন।';
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  async function submit(e) {
    e.preventDefault(); if (f.website) return; setError(''); setDup(false);
    const mobile = f.mobile.trim(), bp = same ? mobile : f.businessPhone.trim();
    if (!PH.test(mobile)) return setError('মোবাইল নম্বর সঠিক লিখুন (01XXXXXXXXX)।');
    if (!PH.test(bp)) return setError('ব্যবসার ফোন নম্বর সঠিক লিখুন (01XXXXXXXXX)।');
    if (!f.businessType) return setError('ব্যবসার ধরন বেছে নিন।');
    if (!agreed) return setError('শর্তাবলীতে সম্মত হতে টিক দিন।');
    if (cool()) return setError('একটু অপেক্ষা করে আবার পাঠান।');
    setBusy(true);
    try {
      const d = { businessName: f.businessName.trim(), ownerFirst: f.ownerFirst.trim(), ownerLast: f.ownerLast.trim(), businessType: f.businessType,
        branches: Math.max(1, parseInt(f.branches, 10) || 1), email: f.email.trim(), mobile, businessPhone: bp, samePhone: same, agreed: true };
      // one registration per mobile number: the request id IS the number, written together with its phoneIndex entry
      const idxRef = doc(db, 'phoneIndex', mobile);
      if ((await getDoc(idxRef)).exists()) { try { localStorage.removeItem('cvt'); } catch (_) {} setDup(true); setBusy(false); return; }
      const batch = writeBatch(db);
      batch.set(doc(db, 'merchantRequests', mobile), { ...d, status: 'pending', createdAt: serverTimestamp() });
      batch.set(idxRef, { createdAt: serverTimestamp() });
      await batch.commit();
      notifyAdmin(Object.entries(d).map(([k, v]) => k + ': ' + v).join('\n'));
      setDone(true);
    } catch (err) {
      try { localStorage.removeItem('cvt'); } catch (_) {}
      // the rules refuse a second request with the same number: confirm it really is a duplicate
      try { if (err?.code === 'permission-denied' && (await getDoc(doc(db, 'phoneIndex', mobile))).exists()) { setDup(true); setBusy(false); return; } } catch (_) {}
      setError('আবেদন পাঠানো যায়নি। ইন্টারনেট ও তথ্য পরীক্ষা করে আবার চেষ্টা করুন।');
    }
    setBusy(false);
  }

  if (done) return <AuthShell title="আবেদন জমা হয়েছে" sub="ধন্যবাদ! Cholvo আপনার আবেদন যাচাই করবে।">
    <div className="doneBox"><span className="okRing big"><Icon n="check" size={34} sw={3} /></span>
      <p>অনুমোদনের পর আপনার login ফোন নম্বর ও পাসওয়ার্ড জানানো হবে।</p></div>
    <button type="button" className="btnPrimary" onClick={onBack}>Login পাতায় ফিরুন</button>
  </AuthShell>;

  return <section className="page register">
    <header className="subHeader">
      <button className="roundBtn" onClick={onBack} type="button" aria-label="Back"><Icon n="back" /></button>
      <div><b>Merchant Registration</b><small>সব তথ্য সঠিকভাবে পূরণ করুন</small></div>
    </header>
    <form className="bookForm" onSubmit={submit}>
      <div className="card stepCard">
        <h3><Icon n="store" size={20} />ব্যবসার তথ্য</h3>
        <Field label="আপনার ব্যবসার নাম" icon="store"><input maxLength="120" value={f.businessName} onChange={e => set('businessName', e.target.value)} required /></Field>
        <div className="two">
          <Field label="মালিকের প্রথম নাম"><input maxLength="60" value={f.ownerFirst} onChange={e => set('ownerFirst', e.target.value)} required /></Field>
          <Field label="মালিকের শেষ নাম"><input maxLength="60" value={f.ownerLast} onChange={e => set('ownerLast', e.target.value)} required /></Field>
        </div>
        <div className="fld"><span className="fldLabel">ব্যবসার ধরন</span>
          <div className="typeGrid two" role="radiogroup">
            {[['Shop', 'store'], ['Restaurant', 'box']].map(([t, ic]) => <button type="button" key={t} role="radio" aria-checked={f.businessType === t} className={'typeBtn' + (f.businessType === t ? ' on' : '')} onClick={() => set('businessType', t)}><Icon n={ic} size={20} />{t}</button>)}
          </div>
        </div>
        <label className="fld"><span className="fldLabel">কয়টি branch রেজিস্টার করবেন</span>
          <span className="stepperBox">
            <button type="button" onClick={() => set('branches', String(Math.max(1, (parseInt(f.branches, 10) || 1) - 1)))} aria-label="কমান">−</button>
            <input type="number" min="1" max="500" value={f.branches} onChange={e => set('branches', e.target.value)} required />
            <button type="button" onClick={() => set('branches', String(Math.min(500, (parseInt(f.branches, 10) || 0) + 1)))} aria-label="বাড়ান">+</button>
          </span>
        </label>
      </div>

      <div className="card stepCard">
        <h3><Icon n="phone" size={20} />যোগাযোগ</h3>
        <Field label="ব্যবসার ইমেইল" icon="mail"><input type="email" maxLength="120" autoComplete="email" value={f.email} onChange={e => set('email', e.target.value)} required /></Field>
        <Field label="মোবাইল নম্বর" icon="phone"><input type="tel" inputMode="numeric" pattern="01[0-9]{9}" placeholder="01XXXXXXXXX" value={f.mobile} onChange={e => { set('mobile', e.target.value); setDup(false); }} required /></Field>
        {dup && <div className="err" role="alert"><Icon n="alert" size={16} />{DUP_MSG}</div>}
        <label className="chk"><input type="checkbox" checked={same} onChange={e => setSame(e.target.checked)} /><span>ব্যবসার ফোন নম্বর আর মোবাইল নম্বর একই</span></label>
        {!same && <Field label="ব্যবসার ফোন নম্বর" icon="phone"><input type="tel" inputMode="numeric" pattern="01[0-9]{9}" placeholder="01XXXXXXXXX" value={f.businessPhone} onChange={e => set('businessPhone', e.target.value)} required /></Field>}
      </div>

      <div className="card stepCard">
        <label className="chk"><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} /><span>আমি Cholvo-র সব শর্তাবলী মেনে রেজিস্ট্রেশন করছি</span></label>
        <button type="button" className="linkBtn left" onClick={() => setShowAgree(true)}><Icon n="doc" size={16} />Merchant Agreement দেখুন</button>
      </div>
      <input className="hpField" tabIndex="-1" autoComplete="off" value={f.website} onChange={e => set('website', e.target.value)} />
      {error && <div className="err" role="alert"><Icon n="alert" size={16} />{error}</div>}
      <div className="stickyBar"><button className="btnPrimary" disabled={busy}>{busy ? <><Spinner />পাঠানো হচ্ছে…</> : <>আবেদন পাঠান<Icon n="next" size={18} /></>}</button></div>
    </form>
    <Sheet open={showAgree} onClose={() => setShowAgree(false)}>
      <h3>Cholvo Courier – Vendor Rules &amp; Regulations</h3>
      <div className="agreeBody">{AGREEMENT.map(s => <div key={s.title}><h4>{s.title}</h4>{s.items.length === 1 && !s.items[0].startsWith('-') && s.title.startsWith('১১') ? <p>{s.items[0]}</p> : <ul>{s.items.map((t, i) => <li key={i}>{t}</li>)}</ul>}</div>)}</div>
      <button type="button" className="btnPrimary" onClick={() => setShowAgree(false)}>বন্ধ করুন</button>
    </Sheet>
  </section>;
}
