import React, { useMemo, useState } from 'react';
import { reportStage, confirmPickup, completeDelivery, decideAssignment } from './riderApi.js';
import { useLang } from './i18n.js';
import { ACTIVE, NEXT, STATUS_OF, tk, stageOf, toMs, startOfToday, typeLabel, pickupName, pickupAddr, dropName, dropAddr, dropPhone, mapsUrl } from './util.js';

export function OrderCard({ o, onOpen }) {
  const { t } = useLang();
  const st = stageOf(o);
  return <article className="orderCard"><button type="button" className="orderSummary" onClick={onOpen}>
    <div className="orderTop"><b>{o.tn}</b><span className="status progress">{t('stage.' + st)}</span></div>
    <small>{typeLabel(o, t)}{o.cod ? ' · COD ' + tk(o.cod) : ''}</small>
    <div className="orderBottom"><span>{pickupName(o)} → {dropName(o)}</span><span>{t('viewDetails')} +</span></div>
  </button></article>;
}

// ---- order detail + stage buttons -------------------------------------------
function Section({ title, rows, addr, phone }) {
  const { t } = useLang();
  return <section className="profileCard" style={{ textAlign: 'left', marginBottom: 12 }}>
    <b style={{ color: 'var(--orange)', fontSize: 12 }}>{title}</b>
    {rows.filter(r => r[1]).map(r => <div className="detailRow" key={r[0]}><span>{r[0]}</span><b>{r[1]}</b></div>)}
    <div className="rowBtns">
      {addr ? <a className="linkAct" href={mapsUrl(addr)} target="_blank" rel="noreferrer">🧭 {t('navigate')}</a> : null}
      {phone ? <a className="linkAct" href={'tel:' + phone}>📞 {t('call')}</a> : null}
    </div>
  </section>;
}

export function Detail({ o, uid, onBack, fee }) {
  const { t } = useLang();
  const [currentStage, setCurrentStage] = useState(() => stageOf(o));
  const st = currentStage, next = NEXT[st];
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  async function advance() {
    if (!next || busy) return;
    if (next === 'PICKED_UP' && !window.confirm(t('ask.PICKED_UP'))) return;
    if (next === 'DELIVERED' && !window.confirm(t('ask.DELIVERED') + (o.cod ? '\n' + t('askCod') + tk(o.cod) : ''))) return;
    setBusy(true); setErr('');
    try {
      if (!o.deliveryId) throw new Error('DELIVERY_ID_MISSING');
      if (next === 'ACCEPTED') await decideAssignment(o.deliveryId, 'accept');
      else if (next === 'GOING_TO_PICKUP') await reportStage(o.deliveryId, 'going_to_pickup');
      else if (next === 'ARRIVED_PICKUP') await reportStage(o.deliveryId, 'arrived_pickup');
      else if (next === 'PICKED_UP') await confirmPickup(o.deliveryId);
      else if (next === 'GOING_TO_CUSTOMER') await reportStage(o.deliveryId, 'going_to_customer');
      else if (next === 'DELIVERED') {
        if (o.source !== 'legacy_order') throw new Error('DELIVERY_PROOF_REQUIRED');
        await completeDelivery(o.deliveryId);
      }
      setCurrentStage(next);
    } catch (ex) { setErr(ex?.code === 'DELIVERY_PROOF_REQUIRED' ? 'Delivery proof is required for this order; proof capture is not yet available in this app.' : ex && ex.code === 'permission-denied' ? t('stepDenied') : (ex?.message || t('stepFail'))); }
    setBusy(false);
  }
  async function reject() {
    if (busy || !window.confirm(t('ask.REJECT'))) return;
    setBusy(true); setErr('');
    try {
      await decideAssignment(o.deliveryId, 'reject', 'Rider declined assignment');
      onBack();
    } catch (ex) { setErr(ex && ex.code === 'permission-denied' ? t('stepDenied') : (ex?.message || t('stepFail'))); setBusy(false); }
  }
  const pickupFirst = ['ASSIGNED', 'ACCEPTED', 'GOING_TO_PICKUP', 'ARRIVED_PICKUP'].includes(st);
  const pickup = <Section key="p" title={t('pickup')} rows={[[t('name'), pickupName(o)], [t('address'), pickupAddr(o)], [t('contact'), o.type === 'order' ? '' : o.phone]]} addr={pickupAddr(o)} phone={o.type === 'order' ? '' : o.phone} />;
  const drop = <Section key="d" title={t('dropoff')} rows={[[t('name'), dropName(o)], [t('address'), dropAddr(o)], [t('contact'), dropPhone(o)]]} addr={dropAddr(o)} phone={dropPhone(o)} />;
  return <section className="bookingView">
    <div className="subHeader"><button className="iconBack" type="button" onClick={onBack}>←</button><div><b>{o.tn}</b><small>{typeLabel(o, t)} · {t('stage.' + st)}</small></div></div>
    <div className="bookForm">
      {pickupFirst ? [pickup, drop] : [drop, pickup]}
      <section className="profileCard" style={{ textAlign: 'left' }}>
        <b style={{ color: 'var(--orange)', fontSize: 12 }}>{t('details')}</b>
        <div className="detailRow"><span>{t('cod')}</span><b>{tk(o.cod)}</b></div>
        {(o.product || o.ptype) && <div className="detailRow"><span>{t('notes')}</span><b>{o.product || o.ptype}</b></div>}
        {(o.hasVoice || o.photoCount) ? <p className="sub">{t('mediaNote')}</p> : null}
      </section>
      {err && <div className="err">{err}</div>}
      {next && <button type="button" className="primary wide bigAct" disabled={busy} onClick={advance}>{busy ? t('wait') : t('act.' + next)}</button>}
      {st === 'ASSIGNED' && <button type="button" className="rejectBtn" disabled={busy} onClick={reject}>{t('rejectOrder')}</button>}
    </div>
  </section>;
}

// ---- history -----------------------------------------------------------------
export function History({ orders }) {
  const { t } = useLang();
  const [period, setPeriod] = useState('all'), [st, setSt] = useState('all');
  const list = useMemo(() => {
    const now = Date.now(), sod = startOfToday(), from = period === 'today' ? sod : period === 'week' ? now - 7 * 864e5 : period === 'month' ? now - 30 * 864e5 : 0;
    return orders.filter(o => ['Delivered', 'Returned'].includes(o.status) && toMs(o.updatedAt) >= from && (st === 'all' || o.status === st));
  }, [orders, period, st]);
  const Chip = ({ v, cur, set, label }) => <button type="button" className={'chip' + (cur === v ? ' on' : '')} onClick={() => set(v)}>{label}</button>;
  return <>
    <div className="pageHeading"><h1>{t('history')}</h1></div>
    <div className="chips">{['all', 'today', 'week', 'month'].map(v => <Chip key={v} v={v} cur={period} set={setPeriod} label={t(v)} />)}</div>
    <div className="chips">{[['all', t('all')], ['Delivered', t('delivered')], ['Returned', t('returned')]].map(([v, l]) => <Chip key={v} v={v} cur={st} set={setSt} label={l} />)}</div>
    {list.length === 0 ? <p className="emptyState">{t('noHistory')}</p> : list.map(o => <article className="orderCard" key={o.id}><div className="orderSummary" style={{ cursor: 'default' }}>
      <div className="orderTop"><b>{o.tn}</b><span className={'status ' + (o.status === 'Delivered' ? 'delivered' : 'returned')}>{o.status}</span></div>
      <small>{o.updatedAt && o.updatedAt.toDate ? o.updatedAt.toDate().toLocaleString() : ''}</small>
      <div className="orderBottom"><span>{pickupName(o)} → {dropName(o)}</span><span>{o.cod ? 'COD ' + tk(o.cod) : ''}</span></div>
    </div></article>)}
  </>;
}

