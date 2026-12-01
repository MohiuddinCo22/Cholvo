import React, { useState } from 'react';
import { useApp } from '../store.jsx';
import { Header, Icon, STEPS, stepIndex, isCancelled } from '../ui.jsx';
import { useMyOrders, useSupport, useTracking } from '../data.js';
import { tnOk } from '../util.js';
import { timeAgo } from './Orders.jsx';

export default function Track({ nav, tn: initial }) {
  const { t, n, lang, toast } = useApp();
  const [input, setInput] = useState(''), [tn, setTn] = useState(initial || '');
  const tracks = useTracking(tn ? [tn] : []);
  const { items } = useMyOrders();
  const support = useSupport();
  const info = tn ? tracks[tn] : null;
  const order = items.find(o => o.tn === tn);

  const go = e => { e.preventDefault(); const v = input.trim().toUpperCase(); if (!tnOk(v)) return toast(t('badTn')); setTn(v); };

  if (!tn) return <div className="page">
    <Header title={t('trackOrder')} onBack={nav.back} />
    <form className="card" onSubmit={go}>
      <div className="cardHead"><h4><Icon n="pin" size={18} />{t('enterTn')}</h4></div>
      <label className="field"><span className="fw"><Icon n="search" size={18} /><input value={input} onChange={e => setInput(e.target.value)} placeholder="CHV-XXXXXX" autoCapitalize="characters" /></span></label>
      <button className="btnPrimary">{t('track')}<Icon n="next" size={18} /></button>
    </form>
  </div>;

  const status = info ? info.status : null;
  const cancelled = isCancelled(status), delivered = status === 'Delivered';
  const idx = stepIndex(status);
  const unknown = info && info.status === 'Unknown';
  const eta = { 0: t('eta0'), 1: t('eta1'), 2: t('eta2'), 3: t('eta3') }[idx];

  return <div className="page trackPage">
    <Header title={t('trackOrder')} sub={'#' + tn} onBack={nav.back} />
    {!info && <div className="card"><p className="sub">{t('loading')}</p></div>}
    {unknown && <div className="inlineErr">{t('tnUnknown')}</div>}
    {info && !unknown && <>
      <div className={'trackHero' + (cancelled ? ' bad' : delivered ? ' ok' : '')}>
        <span className="thIc"><Icon n={cancelled ? 'x' : delivered ? 'check' : 'bike'} size={28} /></span>
        <div><small>{t('currentStatus')}</small><h2>{cancelled ? t('cancelled') : t('st_' + status)}</h2>{!cancelled && <p>{eta}</p>}</div>
      </div>

      {!cancelled && <div className="card">
        <div className="cardHead"><h4>{t('orderProgress')}</h4><em className="tag live">{t('liveTrack')}</em></div>
        <ol className="timeline">
          {STEPS.map((s, i) => {
            const done = i < idx || delivered, now = i === idx && !delivered;
            const at = info.times && info.times[s] && info.times[s].toMillis ? info.times[s].toMillis() : 0;
            return <li key={s} className={done ? 'done' : now ? 'now' : ''}>
              <span className="tlDot">{done ? <Icon n="check" size={14} sw={3} /> : i + 1}</span>
              <span className="tlTx"><b>{t('st_' + s)}</b><small>{t('stSub_' + s)}</small></span>
              {at ? <span className="tlTime">{new Date(at).toLocaleTimeString(lang === 'bn' ? 'bn-BD' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}</span> : null}
            </li>;
          })}
        </ol>
        {info.updatedAt ? <small className="muted">{t('updated')} {timeAgo(info.updatedAt, lang)}</small> : null}
      </div>}

      {order && <div className="card">
        <div className="cardHead"><h4>{order.title}</h4>{order.total ? <b>৳{n(order.total)}</b> : null}</div>
        {order.lines.length > 0 && <ul className="lines">{order.lines.map((i, k) => <li key={k}><span>{i.name} × {n(i.qty)}</span><b>৳{n(i.price * i.qty)}</b></li>)}</ul>}
        {order.total > 0 && <div className="row total"><span>{t('totalCod')}</span><b>৳{n(order.total)}</b></div>}
      </div>}

      <div className="helpCard">
        <span className="hcIc"><Icon n="help" size={22} /></span>
        <span className="hcTx"><b>{t('needHelp')}</b><small>{t('needHelpSub')}</small></span>
        {support.phone ? <a className="hcBtn" href={'tel:' + support.phone}>{t('callSupport')}</a> : <button type="button" className="hcBtn" onClick={() => toast(t('loginForSupport'))}>{t('help')}</button>}
      </div>
    </>}
  </div>;
}
