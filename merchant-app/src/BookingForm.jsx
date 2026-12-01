import React, { useRef, useState } from 'react';
import { postMerchantApi } from './cholvoApi.js';
import MediaPicker from './MediaPicker.jsx';
import { uploadMedia } from './media.js';
import { useBack } from './back.js';
import { Field, Icon, Spinner } from './ui.jsx';
import PickupLocation from './PickupLocation.jsx';

const newTN = () => { const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let r = ''; crypto.getRandomValues(new Uint8Array(6)).forEach(n => r += c[n % c.length]); return 'CHV-' + r; };
const today = () => new Date().toISOString().slice(0, 10);
const STEPS = ['পিকআপ', 'কাস্টমার', 'পার্সেল ও নোট'];
const TYPES = [['Document', 'doc'], ['Parcel', 'box'], ['Food', 'store'], ['Other', 'tag']];

export default function BookingForm({ user, merchant, onDone, onCancel, startAt = 1 }) {
  const [pickupLocation, setPickupLocation] = useState(null);
  const [form, setForm] = useState({ vendor: merchant.businessName || '', phone: merchant.businessPhone || merchant.phone || '', pickup: '', drop: '', customerName: '', customerPhone: '', ptype: 'Parcel', cod: '0', date: today(), later: '' });
  const [step, setStep] = useState(startAt);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [media, setMedia] = useState({ voice: null, photos: [] });
  const refs = [useRef(null), useRef(null), useRef(null)];
  const bookingAttempt = useRef(null);
  const hasM = !!media.voice || media.photos.length > 0;
  useBack(true, () => { if (busy) return; if (step > 1) setStep(step - 1); else onCancel(); }); // Back = previous step, then close
  const set = (k, v) => { bookingAttempt.current = null; setForm(x => ({ ...x, [k]: v })); };
  const setPickup = value => { bookingAttempt.current = null; setPickupLocation(value); };
  const setMediaSafe = value => { bookingAttempt.current = null; setMedia(value); };

  // checks the native constraints of one step's fields (disabled fields are skipped by the browser)
  function validate(i) {
    const root = refs[i - 1].current;
    if (!root) return true;
    for (const el of root.querySelectorAll('input,textarea,select')) {
      if (!el.checkValidity()) { setStep(i); setTimeout(() => el.reportValidity && el.reportValidity(), 60); return false; }
    }
    return true;
  }
  function next() { setError(''); if (validate(step)) setStep(step + 1); }

  async function submit(e) {
    e.preventDefault();
    if (step < 3) return next();
    setError('');
    for (const i of [1, 2, 3]) if (!validate(i)) return;
    setBusy(true);
    try {
      const attempt = bookingAttempt.current || (bookingAttempt.current = { tn: newTN(), idempotencyKey: crypto.randomUUID() });
      const tn = attempt.tn;
      let extra = {};
      if (hasM) {
        if (!/^01[0-9]{9}$/.test(form.phone)) { setError('Vendor ফোন নম্বর সঠিক লিখুন (01XXXXXXXXX)।'); setStep(1); setBusy(false); return; }
        const text = 'vendor: ' + form.vendor;
        await uploadMedia({ tn, type: 'book', phone: form.phone, text, idToken: await user.getIdToken(), voice: media.voice, photos: media.photos });
        extra = { hasVoice: !!media.voice, photoCount: media.photos.length };
      }
      const data = { ...(hasM ? { vendor: form.vendor, phone: form.phone } : { ...form, cod: Number(form.cod) || 0 }), ...(pickupLocation ? { pickupLocation } : {}), ...extra, type: 'book', tn };
      const result = await postMerchantApi('/legacy/parcels', data, { idempotencyKey: attempt.idempotencyKey });
      bookingAttempt.current = null;
      onDone(result.order?.trackingNumber || tn);
    } catch (e) {
      setError(e.media ? e.message : e?.message || 'অর্ডার পাঠানো যায়নি। ইন্টারনেট ও তথ্য আবার পরীক্ষা করুন।');
    }
    setBusy(false);
  }

  return <section className="page booking">
    <header className="subHeader">
      <button className="roundBtn" onClick={onCancel} type="button" aria-label="Back"><Icon n="back" /></button>
      <div><b>নতুন ডেলিভারি বুক করুন</b><small>সব তথ্য সঠিকভাবে পূরণ করুন</small></div>
    </header>

    <ol className="stepper" aria-label="Steps">
      {STEPS.map((s, i) => <li key={s} className={step === i + 1 ? 'now' : step > i + 1 ? 'done' : ''}>
        <span>{step > i + 1 ? <Icon n="check" size={14} sw={3} /> : i + 1}</span><small>{s}</small>
      </li>)}
    </ol>

    <form className="bookForm" onSubmit={submit} noValidate>
      <div className="card stepCard" ref={refs[0]} hidden={step !== 1}>
        <h3><Icon n="store" size={20} />Pickup তথ্য</h3>
        <Field label="Shop / Restaurant নাম" icon="store"><input value={form.vendor} onChange={e => set('vendor', e.target.value)} required={!hasM} disabled={hasM} /></Field>
        <Field label="Vendor ফোন নম্বর" icon="phone"><input inputMode="numeric" pattern="01[0-9]{9}" placeholder="01XXXXXXXXX" value={form.phone} onChange={e => set('phone', e.target.value)} required /></Field>
        <Field label="Pickup address" icon="pin"><textarea rows="2" value={form.pickup} onChange={e => set('pickup', e.target.value)} required={!hasM} disabled={hasM} /></Field>
        <PickupLocation value={pickupLocation} onChange={setPickup} />
      </div>

      <div className="card stepCard" ref={refs[1]} hidden={step !== 2}>
        <h3><Icon n="user2" size={20} />Customer / Delivery তথ্য</h3>
        <Field label="Customer নাম" icon="user2"><input value={form.customerName} onChange={e => set('customerName', e.target.value)} required={!hasM} disabled={hasM} /></Field>
        <Field label="Customer ফোন নম্বর" icon="phone"><input type="tel" inputMode="numeric" pattern="01[0-9]{9}" placeholder="01XXXXXXXXX" value={form.customerPhone} onChange={e => set('customerPhone', e.target.value)} required={!hasM} disabled={hasM} /></Field>
        <Field label="Delivery address" icon="pin"><textarea rows="2" value={form.drop} onChange={e => set('drop', e.target.value)} required={!hasM} disabled={hasM} /></Field>
      </div>

      <div ref={refs[2]} hidden={step !== 3}>
        <div className="card stepCard">
          <h3><Icon n="box" size={20} />Parcel তথ্য</h3>
          <div className="fld"><span className="fldLabel">Parcel type</span>
            <div className="typeGrid" role="radiogroup">
              {TYPES.map(([t, ic]) => <button type="button" key={t} role="radio" aria-checked={form.ptype === t} className={'typeBtn' + (form.ptype === t ? ' on' : '')} disabled={hasM} onClick={() => set('ptype', t)}><Icon n={ic} size={20} />{t}</button>)}
            </div>
          </div>
          <label className="fld"><span className="fldLabel">COD (৳)</span>
            <span className="codBox"><b>৳</b><input type="number" min="0" inputMode="numeric" value={form.cod} disabled={hasM} onChange={e => set('cod', e.target.value)} /></span>
          </label>
          <Field label="Order date" icon="calendar"><input type="date" value={form.date} onChange={e => set('date', e.target.value)} required={!hasM} disabled={hasM} /></Field>
          <Field label="Schedule for later" icon="clock" optional><input type="datetime-local" value={form.later} disabled={hasM} onChange={e => set('later', e.target.value)} /></Field>
        </div>
      </div>

      {/* stays mounted on every step so a recorded voice / chosen photos are never lost */}
      <div hidden={step !== 3}><MediaPicker onChange={setMediaSafe} /></div>

      {error && <div className="err" role="alert">{error}</div>}

      <div className="stickyBar">
        {step > 1 && <button type="button" className="btnGhost slim" onClick={() => { setError(''); setStep(step - 1); }}><Icon n="back" size={18} />পিছনে</button>}
        <button className="btnPrimary" disabled={busy}>
          {busy ? <><Spinner />অর্ডার পাঠানো হচ্ছে…</> : step < 3 ? <>পরবর্তী ধাপ<Icon n="next" size={18} /></> : <>ডেলিভারি বুক করুন<Icon n="check" size={18} /></>}
        </button>
      </div>
    </form>
  </section>;
}
