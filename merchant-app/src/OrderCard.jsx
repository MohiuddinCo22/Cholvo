import React, { useState } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from './firebase.js';
import { Icon, Sheet, Spinner, StatusChip, category, stepOf } from './ui.jsx';

export function fmt(ts) {
  try {
    const d = ts?.toDate ? ts.toDate() : typeof ts === 'string' ? new Date(ts) : null;
    return d ? d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'সময় পাওয়া যায়নি';
  } catch { return 'সময় পাওয়া যায়নি'; }
}

const STEPS = ['Received', 'Picked Up', 'On the Way', 'Delivered'];

export function Timeline({ status }) {
  const cur = stepOf(status);
  return <div className="tl" aria-label={'Status: ' + status}>
    {STEPS.map((s, i) => <div key={s} className={'tlStep' + (i < cur ? ' done' : i === cur ? ' now' : '')}>
      <span className="tlDot">{i < cur || (i === cur && cur === 3) ? <Icon n="check" size={12} sw={3} /> : null}</span>
      <small>{s}</small>
    </div>)}
  </div>;
}

function Row({ icon, k, v }) {
  if (v === undefined || v === null || v === '') return null;
  return <div className="detailRow"><span><Icon n={icon} size={16} />{k}</span><b>{String(v)}</b></div>;
}

export default function OrderCard({ o, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const [sheet, setSheet] = useState(false);
  const [cbusy, setCbusy] = useState(false), [cerr, setCerr] = useState('');
  const cat = category(o);
  const hasRider = o.riderName && o.riderPhone;
  const cancelled = cat === 'cancelled';
  const canCancel = ['Order Received', 'Picked Up'].includes(o.status);
  const who = o.customerName || o.name || o.vendor || 'Delivery order';
  const to = o.drop || o.addr || o.address;
  const cod = o.cod !== undefined ? Number(o.cod) : null;

  async function cancelOrder() {
    setCbusy(true); setCerr('');
    try {
      const b = writeBatch(db);
      b.update(doc(db, 'orders', o.id), { status: 'Cancelled', cancelledBy: 'merchant', updatedAt: serverTimestamp() });
      b.update(doc(db, 'tracking', o.id), { status: 'Cancelled', updatedAt: serverTimestamp() });
      await b.commit();
      setSheet(false);
    } catch (e) {
      setCerr(e.code === 'permission-denied'
        ? 'এখন আর cancel করা যাবে না — ডেলিভারি সম্ভবত On the Way হয়ে গেছে। সাপোর্টে যোগাযোগ করুন।'
        : 'Cancel করা যায়নি। ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন।');
    }
    setCbusy(false);
  }

  return <article className={'order ' + cat}>
    <button type="button" className="orderMain" onClick={() => setOpen(!open)} aria-expanded={open}>
      <div className="orderTop"><b className="tn">{o.tn || o.id}</b><StatusChip status={o.status} /></div>
      <div className="orderWho">
        <div><strong>{who}</strong><small><Icon n="clock" size={13} />{fmt(o.createdAt)}</small></div>
        {cod !== null && cod > 0 && <div className="orderCod"><small>COD</small><b>৳{cod.toLocaleString('en-US')}</b></div>}
      </div>
      {to && <div className="orderTo"><Icon n="pin" size={15} /><span>{to}</span></div>}
      {!cancelled && cat !== 'returned' && <Timeline status={o.status} />}
      <span className="orderMore">{open ? 'বিস্তারিত বন্ধ করুন' : 'বিস্তারিত দেখুন'}<Icon n="down" size={16} className={open ? 'flip' : ''} /></span>
    </button>

    {cancelled
      ? <div className="note danger"><Icon n="x" size={16} />এই ডেলিভারি বাতিল (cancel) করা হয়েছে</div>
      : hasRider
        ? <div className="rider"><span className="riderAv"><Icon n="bike" size={20} /></span><div><b>{o.riderName}</b><small>আপনার Rider</small></div><a className="callPill" href={'tel:' + o.riderPhone}><Icon n="phone" size={16} />Call · {o.riderPhone}</a></div>
        : <div className="note"><Icon n="hourglass" size={16} />Rider এখনো assign করা হয়নি</div>}

    {open && <div className="orderDetails">
      <Row icon="store" k="Pickup" v={o.pickup || o.from} />
      <Row icon="pin" k="Delivery" v={to} />
      <Row icon="user2" k="Customer" v={o.customerName || o.name} />
      <Row icon="phone" k="Customer phone" v={o.customerPhone || o.phone} />
      <Row icon="box" k="Parcel type" v={o.ptype || o.product} />
      <Row icon="tag" k="COD" v={o.cod !== undefined ? '৳' + o.cod : ''} />
      <Row icon="mic" k="ভয়েস/ছবি" v={(o.hasVoice || o.photoCount) ? [o.hasVoice ? 'ভয়েস' : '', o.photoCount ? o.photoCount + ' ছবি' : ''].filter(Boolean).join(' + ') + ' (Cholvo-কে পাঠানো হয়েছে)' : ''} />
    </div>}

    {canCancel && <div className="cancelRow"><button type="button" className="cancelBtn" onClick={() => { setCerr(''); setSheet(true); }}><Icon n="x" size={16} />ডেলিভারি Cancel করুন</button></div>}

    <Sheet open={sheet} onClose={() => !cbusy && setSheet(false)}>
      <span className="sheetIcon danger"><Icon n="alert" size={28} /></span>
      <h3>এই ডেলিভারি cancel করবেন?</h3>
      <p>{o.tn || o.id} — On the Way হয়ে গেলে আর cancel করা যাবে না।</p>
      {cerr && <div className="err">{cerr}</div>}
      <button type="button" className="btnDanger" disabled={cbusy} onClick={cancelOrder}>{cbusy ? <><Spinner />অপেক্ষা করুন…</> : 'হ্যাঁ, Cancel করুন'}</button>
      <button type="button" className="btnGhost" disabled={cbusy} onClick={() => setSheet(false)}>না, রেখে দিন</button>
    </Sheet>
  </article>;
}
