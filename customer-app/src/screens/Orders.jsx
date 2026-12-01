import React, { useState } from 'react';
import { postCholvoApi } from '../api.js';
import { useApp } from '../store.jsx';
import { Empty, Icon, Sheet, Skeleton } from '../ui.jsx';
import { isActiveOrder, useMyOrders } from '../data.js';
import { StatusPill, kindIcon } from './common.jsx';

export function timeAgo(ms, lang) {
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  const bn = lang === 'bn', d = x => (bn ? String(x).replace(/[0-9]/g, c => '০১২৩৪৫৬৭৮৯'[c]) : String(x));
  if (s < 60) return bn ? 'এইমাত্র' : 'just now';
  if (s < 3600) return d(Math.floor(s / 60)) + (bn ? ' মিনিট আগে' : ' min ago');
  if (s < 86400) return d(Math.floor(s / 3600)) + (bn ? ' ঘণ্টা আগে' : ' h ago');
  return d(Math.floor(s / 86400)) + (bn ? ' দিন আগে' : ' d ago');
}

export default function Orders({ nav }) {
  const { t, n, lang, user, toast } = useApp();
  const { items, loading } = useMyOrders();
  const [seg, setSeg] = useState('active'), [sel, setSel] = useState(null), [busy, setBusy] = useState(false);
  const rows = items.filter(o => (seg === 'active') === isActiveOrder(o));

  async function cancel(o) {
    setBusy(true);
    try { await postCholvoApi('/legacy/food-orders/' + encodeURIComponent(o.id) + '/cancel', {}, 'food-cancel-' + o.id); setSel(null); toast(t('cancelledOk')); }
    catch (_) { toast(t('cancelFail')); }
    setBusy(false);
  }
  const open = o => (o.tn ? nav.go('track', { tn: o.tn }) : setSel(o));

  return <div className="page">
    <div className="pageHead"><h2>{t('orders')}</h2></div>
    <div className="seg"><button type="button" className={seg === 'active' ? 'on' : ''} onClick={() => setSeg('active')}>{t('active')}</button><button type="button" className={seg === 'past' ? 'on' : ''} onClick={() => setSeg('past')}>{t('past')}</button></div>
    {!user && <div className="inlineErr info"><Icon n="info" size={16} />{t('loginForFood')} <button type="button" onClick={() => nav.requireAuth(() => {})}>{t('login')}</button></div>}
    {loading && <Skeleton n={3} h={92} />}
    {!loading && !rows.length && <Empty icon="receipt" title={seg === 'active' ? t('noActive') : t('noPast')} text={t('noOrdersSub')} action={<button type="button" className="btnPrimary slim" onClick={() => nav.setTab('home')}>{t('startOrdering')}</button>} />}
    <div className="stack">
      {rows.map(o => <button key={o.key} type="button" className="orderCard" onClick={() => open(o)}>
        <span className="ocIc"><Icon n={kindIcon(o.kind)} size={22} /></span>
        <span className="ocBody">
          <b>{o.title}</b>
          <small>{o.kind === 'food' && o.lines.length ? o.lines.map(i => i.name + ' ×' + n(i.qty)).join(', ') : t('kind_' + o.kind)}{o.tn ? ' · #' + o.tn : ''}</small>
          <small className="muted">{timeAgo(o.at, lang)}{o.total ? ' · ৳' + n(o.total) : ''}</small>
        </span>
        <StatusPill o={o} />
      </button>)}
    </div>

    <Sheet open={!!sel} onClose={() => setSel(null)} title={sel ? sel.title : ''}>
      {sel && <div className="sheetForm">
        <div className="statusBig"><StatusPill o={sel} /></div>
        <ul className="lines">{sel.lines.map((i, k) => <li key={k}><span>{i.name} × {n(i.qty)}</span><b>৳{n(i.price * i.qty)}</b></li>)}</ul>
        <div className="row total"><span>{t('totalCod')}</span><b>৳{n(sel.total)}</b></div>
        <p className="sub">{t('foodTrackNote')}</p>
        {sel.foodStatus === 'placed' && <button type="button" className="btnDanger" disabled={busy} onClick={() => cancel(sel)}>{t('cancelOrder')}</button>}
      </div>}
    </Sheet>
  </div>;
}
