import React, { useEffect, useRef, useState } from 'react';
import { useLang } from './i18n.js';
import { startAlert, stopAlert } from './alertSound.js';
import { chargeOf, dropAddr, pickupAddr, pickupName, respondOrder, tk, typeLabel } from './util.js';
import './strings2.js';

export const OFFER_SECONDS = 60; // fallback only for legacy offers without a server expiry

// Full-screen "new delivery request": sound + vibration, pickup / delivery address, charge, 60 second timer.
// onAnswered(order, 'accept' | 'decline' | 'timeout')
export default function OrderPopup({ o, uid, cfg, startedAt, onAnswered }) {
  const { t } = useLang();
  const expiryMs = o.offerExpiresAt ? Date.parse(o.offerExpiresAt) : (startedAt + OFFER_SECONDS * 1000);
  const offeredAtMs = o.riderAssignedAt ? Date.parse(o.riderAssignedAt) : startedAt;
  const totalSeconds = Math.max(1, Math.ceil((expiryMs - (Number.isFinite(offeredAtMs) ? offeredAtMs : startedAt)) / 1000));
  const remaining = () => Math.max(0, Math.ceil((expiryMs - Date.now()) / 1000));
  const [left, setLeft] = useState(remaining);
  const [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const done = useRef(false);

  useEffect(() => { startAlert(); return stopAlert; }, [o.id]);

  async function answer(kind) {
    if (done.current) return;
    done.current = true; setBusy(kind); setErr(''); stopAlert();
    if (kind === 'timeout') { onAnswered(o, kind); return; }
    try { await respondOrder(o, uid, kind === 'accept'); onAnswered(o, kind); }
    catch (_) { done.current = false; setBusy(''); setErr(t('respondFail')); startAlert(); }
  }

  useEffect(() => {
    const id = setInterval(() => {
      const l = remaining();
      setLeft(l);
      if (l <= 0) { clearInterval(id); answer('timeout'); }
    }, 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.id]);

  const charge = chargeOf(o, cfg), R = 46, C = 2 * Math.PI * R, frac = Math.min(1, left / totalSeconds);
  return <div className="offerWrap" role="alertdialog" aria-modal="true" aria-label={t('newRequest')}>
    <div className="offerCard">
      <div className="offerHead">
        <div className={'offerTimer' + (left <= 10 ? ' low' : '')}>
          <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r={R} className="trk" /><circle cx="50" cy="50" r={R} className="bar" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} /></svg>
          <b>{left}</b><small>{t('secLeft')}</small>
        </div>
        <div><span className="offerBell">🔔</span><h2>{t('newRequest')}</h2><small>{o.tn} · {typeLabel(o, t)}</small></div>
      </div>
      <div className="offerRows">
        <div className="offerRow"><i className="dot p" /><div><small>{t('pickupAddr')}</small><b>{pickupName(o) !== '—' ? pickupName(o) : ''}</b><span>{pickupAddr(o) || '—'}</span></div></div>
        <div className="offerRow"><i className="dot d" /><div><small>{t('deliveryAddr')}</small><span className="strong">{dropAddr(o) || '—'}</span></div></div>
      </div>
      <div className="offerMoney">
        {charge !== null && <div><small>{t('deliveryCharge')}</small><b>{tk(charge)}</b></div>}
        {o.cod ? <div><small>COD</small><b className="cod">{tk(o.cod)}</b></div> : null}
      </div>
      {err && <div className="err">{err}</div>}
      <div className="offerBtns">
        <button type="button" className="offerNo" disabled={!!busy} onClick={() => answer('decline')}>{busy === 'decline' ? '…' : t('decline')}</button>
        <button type="button" className="offerYes" disabled={!!busy} onClick={() => answer('accept')}>{busy === 'accept' ? '…' : t('accept')}</button>
      </div>
    </div>
  </div>;
}
