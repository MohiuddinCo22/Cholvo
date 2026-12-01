import React, { useMemo, useState } from 'react';
import { useApp } from '../store.jsx';
import { Empty, Header, Icon, Sheet, Skeleton } from '../ui.jsx';
import { useMenu } from '../data.js';
import { Avatar, Cover } from './common.jsx';

export default function Store({ nav, store }) {
  const { t, n, cart, cartAdd, cartClear, cartCount, cartTotal } = useApp();
  const { items, err } = useMenu(store.id);
  const [q, setQ] = useState(''), [cat, setCat] = useState('all'), [swap, setSwap] = useState(null);
  const closed = store.open === false;
  const mine = cart.rid === store.id;
  const qty = id => (mine && cart.items[id] ? cart.items[id].qty : 0);

  const cats = useMemo(() => [...new Set((items || []).map(i => i.category).filter(Boolean))], [items]);
  const rows = useMemo(() => (items || []).filter(i => (cat === 'all' || i.category === cat) && (!q.trim() || (i.name + ' ' + (i.description || '')).toLowerCase().includes(q.trim().toLowerCase()))), [items, q, cat]);

  // when no filter is active the menu is shown in sections, one per category (like the Stitch design)
  const groups = useMemo(() => {
    if (cat !== 'all' || q.trim()) return rows.length ? [['', rows]] : [];
    const m = new Map();
    rows.forEach(i => { const k = i.category || ''; if (!m.has(k)) m.set(k, []); m.get(k).push(i); });
    return [...m.entries()].sort((a, b) => (a[0] === '') - (b[0] === ''));
  }, [rows, cat, q]);

  const add = (item, d) => {
    if (closed) return;
    if (!mine && cartCount > 0 && d > 0) { setSwap(item); return; }
    cartAdd(store, item, d);
  };

  return <div className="page storePage">
    <Header title={store.name} sub={store.address} onBack={nav.back} right={<button type="button" className="roundBtn" onClick={() => nav.go('cart')} aria-label={t('cart')}><Icon n="cart" />{cartCount > 0 && <i className="badge">{n(cartCount)}</i>}</button>} />
    <div className="coverWrap">
      <Cover s={store} />
      <span className="coverShade" />
      <em className={'sbChip l ' + (closed ? 'off' : 'on')}>{closed ? t('closed') : t('open')}</em>
      <em className="sbChip r"><Icon n="bike" size={12} />{t('feeByDistance')}</em>
    </div>
    <div className="titleCard">
      <h2>{store.name}</h2>
      {store.cuisine ? <p className="cuisine">{store.cuisine}</p> : null}
      <p className="taddr"><Icon n="pin" size={14} />{store.address}</p>
      <span className="scMeta"><em className="tag soft"><Icon n="cash" size={12} />{t('cod')}</em><em className="tag soft"><Icon n="shield" size={12} />{t('payNoteShort')}</em></span>
    </div>
    {closed && <div className="inlineErr warn"><Icon n="clock" size={16} />{t('storeClosedNote')}</div>}
    <div className="searchBar"><Icon n="search" size={20} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={t('searchItems')} /></div>
    {cats.length > 0 && <div className="chips"><button type="button" className={'chip' + (cat === 'all' ? ' on' : '')} onClick={() => setCat('all')}>{t('all')}</button>{cats.map(c => <button key={c} type="button" className={'chip' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>{c}</button>)}</div>}

    {items === null && <Skeleton n={4} h={96} />}
    {err && <div className="inlineErr">{t('loadFail')}</div>}
    {items && !items.length && !err && <Empty icon="utensils" title={t('menuEmpty')} text={t('menuEmptySub')} />}
    {groups.map(([gname, list]) => <div key={gname} className="menuGroup">
      {gname ? <div className="menuSec"><h3>{gname}</h3><small>{t('nOptions', { n: n(list.length) })}</small></div> : null}
      <div className="menuList">
        {list.map(i => <div key={i.id} className="menuItem">
          <div className="miBody">
            <b>{i.name}</b>
            {i.description ? <p>{i.description}</p> : null}
            <span className="price">৳{n(i.price)}</span>
          </div>
          <div className="miSide">
            {i.photo ? <img src={i.photo} alt="" loading="lazy" /> : <Avatar name={i.name} size={84} icon={store.businessType === 'Shop' ? 'bag' : 'utensils'} />}
            {qty(i.id) > 0
              ? <span className="stepper"><button type="button" onClick={() => add(i, -1)} aria-label="-"><Icon n="minus" size={16} /></button><b>{n(qty(i.id))}</b><button type="button" onClick={() => add(i, 1)} aria-label="+"><Icon n="plus" size={16} /></button></span>
              : <button type="button" className="addBtn" disabled={closed} onClick={() => add(i, 1)}><Icon n="plus" size={16} />{t('add')}</button>}
          </div>
        </div>)}
      </div>
    </div>)}

    {mine && cartCount > 0 && <button type="button" className="cartBar" onClick={() => nav.go('cart')}>
      <span className="cbIc"><Icon n="bag" size={20} /><i>{n(cartCount)}</i></span>
      <span className="cbTx"><b>{t('items', { n: n(cartCount) })} · ৳{n(cartTotal)}</b><small>{store.name}</small></span>
      <span className="cbGo">{t('viewCart')}<Icon n="next" size={16} /></span>
    </button>}

    <Sheet open={!!swap} onClose={() => setSwap(null)} title={t('newCartQ')}>
      <p className="sheetP">{t('newCartP', { a: cart.rname, b: store.name })}</p>
      <div className="sheetBtns">
        <button type="button" className="btnSoft" onClick={() => setSwap(null)}>{t('keepOld')}</button>
        <button type="button" className="btnPrimary" onClick={() => { cartClear(); cartAdd(store, swap, 1); setSwap(null); }}>{t('startNew')}</button>
      </div>
    </Sheet>
  </div>;
}
