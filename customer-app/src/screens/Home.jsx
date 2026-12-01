import React, { useEffect, useState } from 'react';
import { useApp } from '../store.jsx';
import { Icon, Skeleton } from '../ui.jsx';
import { CATEGORIES } from '../config.js';
import { useStores, useMyOrders, isActiveOrder } from '../data.js';
import { Avatar, StoreBig, StatusPill, kindIcon } from './common.jsx';

export default function Home({ nav }) {
  const { t, n, lang, setLang, selAddr, cartCount, locate, pos } = useApp();
  const { list, loading, err, reload } = useStores();
  const { items } = useMyOrders();
  const [q, setQ] = useState('');
  const live = items.find(isActiveOrder);

  useEffect(() => { if (!pos) locate().catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openCat = c => {
    if (c.kind === 'store') nav.openBrowse({ type: c.type });
    else if (c.kind === 'anything') nav.go('anything', { preset: c.preset });
    else if (c.kind === 'parcel') nav.go('parcel', { ptype: c.preset });
    else nav.go('track');
  };
  const search = e => { e.preventDefault(); nav.openBrowse({ q: q.trim() }); };
  const restaurants = (list || []).filter(s => s.businessType !== 'Shop').slice(0, 6);
  const shops = (list || []).filter(s => s.businessType === 'Shop').slice(0, 6);

  return <div className="page home">
    <div className="topBar">
      <img src="/cholvo-logo.png" alt="Cholvo" className="topLogo" width="40" height="40" />
      <button type="button" className="addrChip" onClick={() => nav.go('addresses')}>
        <Icon n="pin" size={16} />
        <span><small>{t('deliverTo')}</small><b>{selAddr ? selAddr.text : t('setAddress')}</b></span>
        <Icon n="down" size={14} />
      </button>
      <button type="button" className="langPill" onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}><Icon n="globe" size={15} />{lang === 'bn' ? 'BN|EN' : 'EN|BN'}</button>
      <button type="button" className="roundBtn cartBtn" onClick={() => nav.go('cart')} aria-label={t('cart')}><Icon n="cart" />{cartCount > 0 && <i className="badge">{n(cartCount)}</i>}</button>
    </div>

    <form className="searchBar" onSubmit={search}>
      <Icon n="search" size={20} />
      <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('searchPh')} enterKeyHint="search" />
      <button type="button" className="micBtn" onClick={() => nav.go('anything', { mode: 'voice' })} aria-label={t('voiceOrder')}><Icon n="mic" size={18} /></button>
    </form>

    <div className="catGrid">
      {CATEGORIES.map(c => <button key={c.id} type="button" className={'cat' + (c.any ? ' any' : '')} onClick={() => openCat(c)}>
        {c.hot && <i className="catTag hot">{t('hot')}</i>}
        {c.any && <i className="catTag any">{t('any')}</i>}
        <span className="catIc"><Icon n={c.icon} size={24} /></span>
        <b>{t('cat_' + c.id)}</b>
        <small>{t('cat_' + c.id + '_sub')}</small>
      </button>)}
    </div>

    {live && <button type="button" className="liveStrip" onClick={() => (live.tn ? nav.go('track', { tn: live.tn }) : nav.setTab('orders'))}>
      <span className="liveIc"><Icon n={kindIcon(live.kind)} size={20} /></span>
      <span className="liveTx"><small>{t('liveOrder')}{live.tn ? ' #' + live.tn : ''}</small><b>{live.title}</b><StatusPill o={live} /></span>
      <span className="liveGo">{t('track')}<Icon n="next" size={16} /></span>
    </button>}

    <div className="concierge">
      <span className="cTag"><Icon n="spark" size={14} />{t('conciergeTag')}</span>
      <h2>{t('conciergeH')}</h2>
      <p>{t('conciergeP')}</p>
      <div className="cBtns">
        <button type="button" className="cWhite" onClick={() => nav.go('anything', { mode: 'voice' })}><Icon n="mic" size={18} />{t('voiceOrder')}</button>
        <button type="button" className="cGhost" onClick={() => nav.go('anything', { mode: 'photo' })}><Icon n="camera" size={18} />{t('photoOrder')}</button>
      </div>
    </div>

    <div className="secHead"><div><h3>{t('restaurants')}</h3><small>{t('restaurantsSub')}</small></div><button type="button" className="linkBtn" onClick={() => nav.openBrowse({ type: 'Restaurant' })}>{t('seeAll')}</button></div>
    {loading && <Skeleton n={3} />}
    {err && <div className="inlineErr">{t('loadFail')} <button type="button" onClick={reload}>{t('retry')}</button></div>}
    {!loading && !err && !restaurants.length && <div className="soon"><Avatar name="C" size={44} icon="utensils" /><span><b>{t('noStoresYet')}</b><small>{t('noStoresSub')}</small></span></div>}
    <div className="hScroll">{restaurants.map(s => <StoreBig key={s.id} s={s} onOpen={nav.openStore} />)}</div>

    {shops.length > 0 && <>
      <div className="secHead"><div><h3>{t('shopsMart')}</h3><small>{t('shopsSub')}</small></div><button type="button" className="linkBtn" onClick={() => nav.openBrowse({ type: 'Shop' })}>{t('seeAll')}</button></div>
      <div className="hScroll">{shops.map(s => <StoreBig key={s.id} s={s} onOpen={nav.openStore} />)}</div>
    </>}

    <div className="payNote"><Icon n="shield" size={16} /><span>{t('payNote')}</span></div>
  </div>;
}
