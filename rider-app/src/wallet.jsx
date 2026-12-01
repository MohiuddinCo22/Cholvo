import React, { useEffect, useState } from 'react';
import { getMyWallet, listMyWalletTransactions } from './riderApi.js';
import { useLang } from './i18n.js';
import './strings.js';

// Wallet API amounts are integer poisha. Always display BDT with exactly two decimals.
const money = value => '৳' + ((Number(value) || 0) / 100).toLocaleString('en-BD', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const dateLabel = value => {
  if (!value) return '';
  const date = value?.seconds ? new Date(value.seconds * 1000) : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
};

export function useWallet(uid) {
  const [wallet, setWallet] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  async function refresh() {
    if (!uid) { setWallet(null); setTransactions([]); return; }
    setLoading(true);
    setErr('');
    try {
      const [summary, history] = await Promise.all([getMyWallet(), listMyWalletTransactions(50)]);
      setWallet(summary?.wallet || null);
      setTransactions(Array.isArray(history?.transactions) ? history.transactions : []);
    } catch (error) {
      setErr(error?.code || error?.message || 'WALLET_LOAD_FAILED');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    if (!uid) { setWallet(null); setTransactions([]); setErr(''); return undefined; }
    setLoading(true);
    setErr('');
    Promise.all([getMyWallet(), listMyWalletTransactions(50)])
      .then(([summary, history]) => {
        if (!active) return;
        setWallet(summary?.wallet || null);
        setTransactions(Array.isArray(history?.transactions) ? history.transactions : []);
      })
      .catch(error => { if (active) setErr(error?.code || error?.message || 'WALLET_LOAD_FAILED'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [uid]);

  return { wallet, transactions, loading, err, refresh };
}

function Txns({ rows, onBack }) {
  const { t } = useLang();
  return <>
    <div className="subHeader inline"><button className="iconBack" type="button" onClick={onBack}>←</button><div><b>{t('txns')}</b></div></div>
    {rows.length === 0 ? <p className="emptyState">{t('noTxns')}</p> : rows.map(row => {
      const amount = Number(row.amountMinor) || 0;
      return <article className="orderCard" key={row.id}>
        <div className="orderSummary" style={{ cursor: 'default' }}>
          <div className="orderTop">
            <b>{row.description || row.entryType || t('walletTransaction')}</b>
            <b className={'amt ' + (amount > 0 ? 'plus' : amount < 0 ? 'minus' : 'muted')}>{amount > 0 ? '+' : amount < 0 ? '−' : ''}{money(Math.abs(amount))}</b>
          </div>
          <small>{[dateLabel(row.createdAt), row.status || ''].filter(Boolean).join(' · ')}</small>
        </div>
      </article>;
    })}
  </>;
}

export function Wallet({ rider, uid, w }) {
  const { t } = useLang();
  const [sub, setSub] = useState('main');
  const [copied, setCopied] = useState(false);
  if (sub === 'txns') return <Txns rows={w.transactions} onBack={() => setSub('main')} />;

  const wallet = w.wallet;
  const balance = Number(wallet?.balanceMinor) || 0;
  const withdrawable = Number(wallet?.withdrawableMinor) || 0;
  const direction = wallet?.balanceDirection || (balance > 0 ? 'company_owes_rider' : balance < 0 ? 'rider_owes_company' : 'settled');
  const directionText = direction === 'company_owes_rider' ? t('walletCompanyOwes')
    : direction === 'rider_owes_company' ? t('walletRiderOwes') : t('walletSettled');
  const code = rider.riderCode || '';

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (_) {}
  }

  return <>
    <div className="pageHeading"><h1>{t('myWallet')}</h1><p>{t('walletLiveFromApi')}</p></div>
    {w.err && <div className="err">{t('walletLoadError')} ({w.err})</div>}
    <section className="walletCard">
      <div className="wHead">
        {rider.photo ? <img className="wAvatar" src={rider.photo} alt="" /> : <div className="avatar">{(rider.name || '?').slice(0, 1).toUpperCase()}</div>}
        <div><small>{t('hello')}</small><h2>{rider.name}</h2></div>
      </div>
      <small className="balLabel">{t('currentBalance')}</small>
      <div className={'balance' + (balance < 0 ? ' due' : '')}>{w.loading && !wallet ? '—' : money(balance)}</div>
      <p className="walletDirection">{w.loading && !wallet ? t('walletLoading') : directionText}</p>
      <div className="walletMiniStats">
        <div><small>{t('walletWithdrawable')}</small><b>{w.loading && !wallet ? '—' : money(withdrawable)}</b></div>
        <div><small>{t('walletCurrency')}</small><b>{wallet?.currencyCode || 'BDT'}</b></div>
      </div>
      <button type="button" className="outlineBtn" onClick={() => setSub('txns')}>{t('allTxns')}</button>
      <button type="button" className="linkBtn" disabled={w.loading} onClick={w.refresh}>{w.loading ? t('wait') : t('walletRefresh')}</button>
      <p className="walletNote">{t('walletLedgerNote')}</p>
    </section>
    {w.loading && !wallet && <p className="emptyState">{t('walletLoading')}</p>}
    {!w.loading && !w.err && wallet && w.transactions.length === 0 && <p className="emptyState">{t('noTxns')}</p>}
    <section className="statsGrid two">
      <div className="statCard"><b>{rider.rating ? Number(rider.rating).toFixed(1) : '—'}</b><small>{t('ratings')}</small></div>
      <div className="statCard"><b>{w.transactions.length}</b><small>{t('walletRecentCount')}</small></div>
    </section>
    <section className="referCard">
      <h2>{t('referTitle')}</h2><p>{t('referSub')}</p>
      {code ? <div className="referCode"><span>{t('yourId')}</span><b>{code}</b><button type="button" className="linkBtn" onClick={copy}>{copied ? t('copied') : t('copy')}</button></div> : null}
    </section>
  </>;
}
