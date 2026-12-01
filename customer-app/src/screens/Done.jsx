import React from 'react';
import { useApp } from '../store.jsx';
import { Icon } from '../ui.jsx';

export default function Done({ nav, kind, tn }) {
  const { t } = useApp();
  return <div className="page donePage">
    <span className="doneIc"><Icon n="check" size={44} sw={3} /></span>
    <h1>{t('orderSent')}</h1>
    <p>{t('done_' + kind)}</p>
    {tn ? <div className="tnBox"><small>{t('trackingNo')}</small><b>{tn}</b></div> : null}
    <div className="sheetBtns col">
      {tn ? <button type="button" className="btnPrimary" onClick={() => nav.reset('orders', { name: 'track', props: { tn } })}>{t('trackNow')}<Icon n="next" size={18} /></button>
        : <button type="button" className="btnPrimary" onClick={() => nav.reset('orders')}>{t('viewOrders')}<Icon n="next" size={18} /></button>}
      <button type="button" className="btnSoft" onClick={() => nav.reset('home')}>{t('backHome')}</button>
    </div>
  </div>;
}
