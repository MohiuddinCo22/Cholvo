import React, { useEffect, useState } from 'react';
import { auth } from '../firebase.js';
import { useApp } from '../store.jsx';
import { Field, Header, Icon, Spinner } from '../ui.jsx';
import { routeKm, postCholvoApi } from '../api.js';
import { codCharge, deliveryCharge, phoneOk } from '../util.js';

const TYPES = ['Document', 'Parcel', 'Food', 'Other'];
const today = () => new Date().toISOString().slice(0, 10);

export default function Parcel({ nav, ptype }) {
  const { t, n, profile, refreshProfile, selAddr, addHist, toast } = useApp();
  const [f, setF] = useState({ pickup: selAddr ? selAddr.text : '', drop: '', rName: '', rPhone: '', ptype: TYPES.includes(ptype) ? ptype : 'Parcel', cod: '', later: '' });
  const [pickupLocation, setPickupLocation] = useState(null);
  const [km, setKm] = useState(null), [calc, setCalc] = useState(false), [kmErr, setKmErr] = useState(false), [busy, setBusy] = useState(false), [requestKey, setRequestKey] = useState('');
  const set = (k, v) => { setRequestKey(''); setF(x => ({ ...x, [k]: v })); };

  // road distance whenever both addresses look complete
  useEffect(() => {
    setKm(null); setKmErr(false);
    if (f.pickup.trim().length < 5 || f.drop.trim().length < 5) return undefined;
    let live = true; setCalc(true);
    const id = setTimeout(() => routeKm(f.pickup, f.drop).then(d => { if (live) setKm(d); }).catch(() => { if (live) setKmErr(true); }).finally(() => { if (live) setCalc(false); }), 800);
    return () => { live = false; clearTimeout(id); setCalc(false); };
  }, [f.pickup, f.drop]);

  const cod = Math.max(0, +f.cod || 0);
  const delivery = km != null ? deliveryCharge(km) : null;
  const codFee = codCharge(cod);

  async function submit(e) {
    e.preventDefault();
    if (f.pickup.trim().length < 5 || f.drop.trim().length < 5) return toast(t('errAddr'));
    if (!f.rName.trim()) return toast(t('errReceiver'));
    if (!phoneOk(f.rPhone.replace(/\s+/g, ''))) return toast(t('errPhone'));
    const u = auth.currentUser;
    if (!u) { nav.requireAuth(() => submit(e)); return; }
    setBusy(true);
    try {
      const p = profile || await refreshProfile();
      if (!p) { setBusy(false); toast(t('errNotCustomer')); return; }
      const key = requestKey || crypto.randomUUID();
      setRequestKey(key);
      const result = await postCholvoApi('/legacy/parcels', {
        type: 'book',
        pickup: f.pickup.trim().slice(0, 300),
        ...(pickupLocation ? { pickupLocation } : {}),
        drop: f.drop.trim().slice(0, 300),
        customerName: f.rName.trim().slice(0, 120),
        customerPhone: f.rPhone.replace(/\s+/g, ''),
        ptype: f.ptype,
        cod,
        date: today(),
        ...(f.later.trim() ? { later: f.later.trim().slice(0, 40) } : {}),
      }, key);
      const tn = result.order.trackingNumber;
      setRequestKey('');
      addHist({ tn, kind: 'parcel', title: t('parcelTo', { name: f.rName.trim() }), total: (delivery || 0) + codFee, at: Date.now() });
      nav.reset('orders', { name: 'done', props: { kind: 'parcel', tn } });
    } catch (er) { toast(er && er.code === 'permission-denied' ? t('errPerm') : t('orderFail')); }
    setBusy(false);
  }

  return <form className="page parcel" onSubmit={submit} noValidate>
    <Header title={t('sendParcel')} sub={t('parcelSub')} onBack={nav.back} />
    <div className="card">
      <div className="cardHead"><h4><Icon n="store" size={18} />{t('pickupFrom')}</h4>{selAddr && f.pickup !== selAddr.text && <button type="button" className="linkBtn" onClick={() => set('pickup', selAddr.text)}>{t('useMyAddress')}</button>}</div>
      <Field label={t('pickupAddress')} icon="pin"><textarea rows={2} value={f.pickup} maxLength={300} onChange={e => set('pickup', e.target.value)} placeholder={t('addressPh')} /></Field>
      <PickupLocation value={pickupLocation} onChange={v => { setPickupLocation(v); setRequestKey(''); }} />
    </div>
    <div className="card">
      <div className="cardHead"><h4><Icon n="user" size={18} />{t('deliverTo')}</h4></div>
      <Field label={t('receiverName')} icon="user"><input value={f.rName} maxLength={120} onChange={e => set('rName', e.target.value)} autoComplete="off" /></Field>
      <Field label={t('receiverPhone')} icon="phone"><input type="tel" inputMode="numeric" placeholder="01XXXXXXXXX" value={f.rPhone} onChange={e => set('rPhone', e.target.value)} /></Field>
      <Field label={t('dropAddress')} icon="pin"><textarea rows={2} value={f.drop} maxLength={300} onChange={e => set('drop', e.target.value)} placeholder={t('addressPh')} /></Field>
    </div>
    <div className="card">
      <div className="cardHead"><h4><Icon n="box" size={18} />{t('parcelDetails')}</h4></div>
      <div className="chips">{TYPES.map(k => <button key={k} type="button" className={'chip' + (f.ptype === k ? ' on' : '')} onClick={() => set('ptype', k)}>{t('pt_' + k)}</button>)}</div>
      <Field label={t('codAmount')} icon="cash" hint={t('codHint')}><input type="number" inputMode="numeric" min="0" max="10000000" placeholder="0" value={f.cod} onChange={e => set('cod', e.target.value)} /></Field>
      <Field label={t('pickupTime')} icon="clock" hint={t('pickupTimeHint')}><input value={f.later} maxLength={40} onChange={e => set('later', e.target.value)} placeholder={t('pickupTimePh')} /></Field>
    </div>
    <div className="card bill">
      <div className="row"><span>{t('roadDistance')}</span><b>{calc ? <Spinner /> : km != null ? n(km.toFixed(1)) + ' km' : '—'}</b></div>
      <div className="row"><span>{t('deliveryCharge')}</span><b>{delivery != null ? '৳' + n(delivery) : '—'}</b></div>
      <div className="row"><span>{t('codCharge')}</span><b>৳{n(codFee)}</b></div>
      <div className="row total"><span>{t('estTotal')}</span><b>{delivery != null ? '৳' + n(delivery + codFee) : '—'}</b></div>
      {kmErr && <p className="sub warnTx">{t('distFail')}</p>}
    </div>
    <div className="stickyAct"><button className="btnPrimary" disabled={busy}>{busy ? <><Spinner />{t('wait')}</> : <>{t('bookPickup')}<Icon n="next" size={18} /></>}</button></div>
  </form>;
}
