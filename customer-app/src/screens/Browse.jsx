import React, { useMemo, useState } from 'react';
import { useApp } from '../store.jsx';
import { Empty, Icon, Skeleton } from '../ui.jsx';
import { useStores } from '../data.js';
import { StoreBig } from './common.jsx';

export default function Browse({ nav, init }) {
  const { t } = useApp();
  const { list, loading, err, reload } = useStores();
  const [q, setQ] = useState(init.q || ''), [type, setType] = useState(init.type || 'all');
  const rows = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (list || []).filter(s => (type === 'all' || (type === 'Shop' ? s.businessType === 'Shop' : s.businessType !== 'Shop'))
      && (!k || (s.name + ' ' + (s.address || '') + ' ' + (s.cuisine || '')).toLowerCase().includes(k)));
  }, [list, q, type]);
  return <div className="page">
    <div className="pageHead"><h2>{t('browse')}</h2><button type="button" className="roundBtn" onClick={reload} aria-label={t('retry')}><Icon n="refresh" /></button></div>
    <div className="searchBar"><Icon n="search" size={20} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={t('searchStores')} /></div>
    <div className="chips">
      {[['all', t('all')], ['Restaurant', t('restaurants')], ['Shop', t('shopsMart')]].map(([k, l]) => <button key={k} type="button" className={'chip' + (type === k ? ' on' : '')} onClick={() => setType(k)}>{l}</button>)}
    </div>
    {loading && <Skeleton n={5} />}
    {err && <div className="inlineErr">{t('loadFail')} <button type="button" onClick={reload}>{t('retry')}</button></div>}
    {!loading && !err && !rows.length && <Empty icon="search" title={t('nothingFound')} text={t('nothingFoundSub')} />}
    <div className="stack">{rows.map(s => <StoreBig key={s.id} s={s} onOpen={nav.openStore} />)}</div>
  </div>;
}
