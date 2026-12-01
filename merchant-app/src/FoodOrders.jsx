import React, { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase.js';
import { getMerchantApi, postMerchantApi } from './cholvoApi.js';
import { useBack } from './back.js';
import { fmt } from './OrderCard.jsx';
import { Empty, Icon, Sheet, Skeleton, Spinner } from './ui.jsx';

const tk = n => '৳' + (Number(n) || 0).toLocaleString('en-US');
const ms = o => (o.createdAt && o.createdAt.toMillis ? o.createdAt.toMillis() : Date.parse(o.createdAt || '') || Date.now());
const FINAL = s => /^(Delivered|Cancelled|Returned)/i.test(s || '');
const TRACK_BN = { 'Order Received': 'রাইডার ঠিক করা হচ্ছে', 'Picked Up': 'রাইডার অর্ডার নিয়েছে', 'On the Way': 'ডেলিভারির পথে', Delivered: 'ডেলিভারি সম্পন্ন', Cancelled: 'বাতিল', Returned: 'রিটার্ন' };

// Customer orders placed from the Cholvo Customer App. Data: foodOrders (customerUid, merchantUid == this store).
// Accept = creates the rider delivery (orders/{tn} + tracking/{tn}) and marks the foodOrder accepted, in ONE batch.
export default function FoodOrders({ user, merchant, onBack }) {
  const isFood = merchant.businessType !== 'Shop';
  const [orders, setOrders] = useState(null), [err, setErr] = useState(''), [tab, setTab] = useState('new'), [busy, setBusy] = useState(''), [rej, setRej] = useState(null), [tracks, setTracks] = useState({});
  useBack(true, onBack);

  useEffect(() => {
    let live = true;
    const refresh = async () => {
      try {
        const result = await getMerchantApi('/legacy/food-orders');
        if (live) { setOrders((result.foodOrders || []).sort((a, b) => ms(b) - ms(a))); setErr(''); }
      } catch (e) {
        if (live && orders === null) { setOrders([]); setErr('অর্ডার লোড হয়নি (' + (e.code || 'error') + ')'); }
      }
    };
    refresh();
    const timer = setInterval(refresh, 12000);
    return () => { live = false; clearInterval(timer); };
  }, [user.uid]);

  const tns = useMemo(() => (orders || []).filter(o => o.tn).slice(0, 25).map(o => o.tn), [orders]);
  const key = tns.join('|');
  useEffect(() => {
    const offs = tns.map(tn => onSnapshot(doc(db, 'tracking', tn), s => setTracks(m => ({ ...m, [tn]: s.exists() ? s.data().status : '' })), () => {}));
    return () => offs.forEach(f => f());
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const group = o => o.status === 'placed' ? 'new'
    : (o.status === 'accepted' || o.status === 'ready') ? (FINAL(tracks[o.tn]) ? 'done' : 'active') : 'done';
  const lists = useMemo(() => { const g = { new: [], active: [], done: [] }; (orders || []).forEach(o => g[group(o)].push(o)); return g; }, [orders, tracks]); // eslint-disable-line react-hooks/exhaustive-deps

  async function accept(o) {
    setBusy(o.id); setErr('');
    try {
      await postMerchantApi('/legacy/food-orders/' + encodeURIComponent(o.id) + '/decision', { decision: 'accept' });
      setTab('active');
    } catch (e) { setErr(e.code === 'permission-denied' ? 'অর্ডার গ্রহণ করা যায়নি। হয়তো কাস্টমার আগেই বাতিল করেছে।' : 'অর্ডার গ্রহণ করা যায়নি। ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন।'); }
    setBusy('');
  }
  async function setStatus(o, status) {
    setBusy(o.id); setErr('');
    try {
      const decision = status === 'ready' ? 'ready' : status === 'rejected' ? 'reject' : null;
      if (!decision) throw new Error('Unsupported food-order decision.');
      await postMerchantApi('/legacy/food-orders/' + encodeURIComponent(o.id) + '/decision', decision === 'reject'
        ? { decision, reason: 'Merchant declined this order.' }
        : { decision });
      setRej(null);
    }
    catch (e) { setErr(e?.code === 'FOOD_ORDER_NOT_PLACED' ? 'অর্ডারটি ইতিমধ্যে পরিবর্তিত হয়েছে। তালিকা রিফ্রেশ করুন।' : 'আপডেট করা যায়নি। আবার চেষ্টা করুন।'); }
    setBusy('');
  }

  const shown = lists[tab];
  const tabs = [['new', 'নতুন'], ['active', 'চলমান'], ['done', 'শেষ']];

  return <section className="page">
    <header className="subHeader">
      <button className="roundBtn" onClick={onBack} type="button" aria-label="Back"><Icon n="back" /></button>
      <div><b>কাস্টমার অর্ডার</b><small>{merchant.businessName || 'Store'}</small></div>
    </header>
    <div className="pageBody">
      <div className="seg" role="tablist">
        {tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{lists[k].length > 0 && <span className={'foCount' + (k === 'new' ? ' hot' : '')}>{lists[k].length}</span>}</button>)}
      </div>
      {err && <div className="err"><Icon n="alert" size={16} />{err}</div>}
      {orders === null ? <><Skeleton h={190} /><Skeleton h={190} /></> : shown.length === 0
        ? <Empty icon="utensils" title={tab === 'new' ? 'নতুন কোনো অর্ডার নেই' : tab === 'active' ? 'চলমান কোনো অর্ডার নেই' : 'এখনো কিছু নেই'} text={tab === 'new' ? 'কাস্টমার অর্ডার দিলে এখানে সাথে সাথে দেখা যাবে। অ্যাপ খোলা রাখুন।' : ''} />
        : shown.map(o => {
          const ts = o.tn ? tracks[o.tn] : '';
          const total = (Number(o.foodTotal) || 0) + (Number(o.deliveryFee) || 0);
          return <article key={o.id} className={'fo' + (o.status === 'placed' ? ' fresh' : '')}>
            <div className="foTop">
              <span className="foTime"><Icon n="clock" size={14} />{fmt(o.createdAt)}</span>
              {o.tn ? <span className="foTn">{o.tn}</span> : null}
              <span className={'foSt ' + (o.status === 'placed' ? 'new' : o.status === 'rejected' || o.status === 'cancelled' ? 'bad' : 'ok')}>
                {o.status === 'placed' ? 'নতুন অর্ডার' : o.status === 'rejected' ? 'বাতিল করেছেন' : o.status === 'cancelled' ? 'কাস্টমার বাতিল করেছে' : ts ? (TRACK_BN[ts] || ts) : o.status === 'ready' ? 'খাবার তৈরি' : 'গ্রহণ করা হয়েছে'}
              </span>
            </div>
            <div className="foWho"><b>{o.customerName}</b><a href={'tel:' + o.customerPhone} className="foCall"><Icon n="phone" size={15} />{o.customerPhone}</a></div>
            <ul className="foItems">{(o.items || []).map((i, k) => <li key={k}><span><b>{i.qty}×</b> {i.name}</span><em>{tk(i.price * i.qty)}</em></li>)}</ul>
            {o.note ? <div className="foNote"><Icon n="alert" size={15} />{o.note}</div> : null}
            <div className="foAddr"><Icon n="pin" size={15} /><span>{o.address}</span></div>
            <div className="foSum"><span>{isFood ? 'খাবার' : 'পণ্য'} {tk(o.foodTotal)} + ডেলিভারি {tk(o.deliveryFee)}</span><b>মোট {tk(total)}</b></div>
            {o.status === 'placed' && <div className="foAct">
              <button type="button" className="btnSoft" disabled={busy === o.id} onClick={() => setRej(o)}>বাতিল</button>
              <button type="button" className="btnPrimary" disabled={busy === o.id} onClick={() => accept(o)}>{busy === o.id ? <><Spinner />অপেক্ষা…</> : <><Icon n="check" size={18} sw={2.6} />গ্রহণ করুন</>}</button>
            </div>}
            {o.status === 'accepted' && !FINAL(ts) && <button type="button" className="btnPrimary" disabled={busy === o.id} onClick={() => setStatus(o, 'ready')}>{busy === o.id ? <Spinner /> : <><Icon n="check" size={18} sw={2.6} />{isFood ? 'খাবার তৈরি হয়েছে' : 'পণ্য প্রস্তুত'}</>}</button>}
          </article>;
        })}
    </div>

    <Sheet open={!!rej} onClose={() => !busy && setRej(null)}>
      {rej && <>
        <span className="sheetIcon danger"><Icon n="x" size={26} /></span>
        <h3>এই অর্ডার বাতিল করবেন?</h3>
        <p>{rej.customerName} এর অর্ডার বাতিল হবে এবং কাস্টমারকে জানানো হবে।</p>
        <button type="button" className="btnDanger" disabled={!!busy} onClick={() => setStatus(rej, 'rejected')}>{busy ? <><Spinner />অপেক্ষা করুন…</> : 'হ্যাঁ, বাতিল করুন'}</button>
        <button type="button" className="btnGhost" disabled={!!busy} onClick={() => setRej(null)}>না, রেখে দিন</button>
      </>}
    </Sheet>
  </section>;
}
