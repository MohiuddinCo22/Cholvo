import React from 'react';
import { useApp } from '../store.jsx';
import { Icon } from '../ui.jsx';

const GRAD = ['#fe6500,#ff9d4d', '#0e1c2f,#3a4d73', '#a33e00,#ff7a2a', '#1f3a5f,#4d7fb8', '#7d2d00,#fe6500', '#29486d,#6886ae'];
const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
export const initials = s => String(s || '?').trim().split(/\s+/).slice(0, 2).map(w => Array.from(w)[0] || '').join('').toUpperCase();

export function Avatar({ name, size = 56, icon }) {
  const g = GRAD[hash(String(name || '')) % GRAD.length].split(',');
  return <span className="avatar" style={{ width: size, height: size, background: `linear-gradient(135deg,${g[0]},${g[1]})`, fontSize: size * 0.34 }}>{icon ? <Icon n={icon} size={size * 0.46} /> : initials(name)}</span>;
}

// Cover image (merchant's photo) or a coloured placeholder with the store's initials.
export function Cover({ s, className = '' }) {
  if (s.photo) return <img className={'coverImg ' + className} src={s.photo} alt="" loading="lazy" />;
  const g = GRAD[hash(String(s.name || '')) % GRAD.length].split(',');
  return <span className={'coverImg ph ' + className} style={{ background: `linear-gradient(135deg,${g[0]},${g[1]})` }}><Icon n={s.businessType === 'Shop' ? 'basket' : 'utensils'} size={44} /></span>;
}

// Big photo card (Stitch "Top Rated Near You" style) used on Home carousels and in Browse.
export function StoreBig({ s, onOpen }) {
  const { t } = useApp();
  const closed = s.open === false;
  return <button type="button" className={'storeBig' + (closed ? ' closed' : '')} onClick={() => onOpen(s)}>
    <span className="sbImg">
      <Cover s={s} />
      <em className={'sbChip l ' + (closed ? 'off' : 'on')}>{closed ? t('closed') : t('open')}</em>
      <em className="sbChip r"><Icon n="cash" size={12} />{t('cod')}</em>
    </span>
    <span className="sbBody">
      <span className="sbTx"><b>{s.name}</b><small>{s.cuisine || (s.businessType === 'Shop' ? t('shop') : t('restaurant'))}</small>
        <span className="sbAddr"><Icon n="pin" size={12} />{s.address}</span></span>
      <span className="sbGo"><Icon n="next" size={18} /></span>
    </span>
  </button>;
}

export function StoreCard({ s, onOpen }) {
  const { t } = useApp();
  const closed = s.open === false;
  return <button type="button" className={'storeCard' + (closed ? ' closed' : '')} onClick={() => onOpen(s)}>
    {s.photo ? <img className="scThumb" src={s.photo} alt="" loading="lazy" /> : <Avatar name={s.name} size={62} icon={s.businessType === 'Shop' ? 'basket' : 'utensils'} />}
    <span className="scBody">
      <b>{s.name}</b>
      <small>{s.address}</small>
      <span className="scMeta">
        <em className={closed ? 'tag off' : 'tag on'}>{closed ? t('closed') : t('open')}</em>
        <em className="tag soft">{s.businessType === 'Shop' ? t('shop') : t('restaurant')}</em>
        <em className="tag soft"><Icon n="cash" size={12} />{t('cod')}</em>
      </span>
    </span>
    <Icon n="right" size={18} className="scGo" />
  </button>;
}

// Human text for an order row (works for food, parcel and order-anything).
export function statusInfo(o, t) {
  const s = o.track && o.track.status;
  if (o.kind === 'food' && !o.tn) {
    const m = { placed: ['waitingRest', 'wait'], accepted: ['restAccepted', 'go'], ready: ['foodReady', 'go'], rejected: ['restRejected', 'bad'], cancelled: ['cancelled', 'bad'] }[o.foodStatus] || ['waitingRest', 'wait'];
    return { text: t(m[0]), tone: m[1] };
  }
  if (!s || s === 'Unknown') return { text: t('st_Order Received'), tone: 'wait' };
  if (/cancel/i.test(s)) return { text: t('cancelled'), tone: 'bad' };
  if (/return/i.test(s)) return { text: s, tone: 'bad' };
  return { text: t('st_' + s), tone: s === 'Delivered' ? 'ok' : 'go' };
}

export function StatusPill({ o }) {
  const { t } = useApp();
  const i = statusInfo(o, t);
  return <span className={'pill ' + i.tone}>{i.text}</span>;
}

export const kindIcon = k => (k === 'food' ? 'utensils' : k === 'anything' ? 'spark' : 'box');
