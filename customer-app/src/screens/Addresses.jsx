import React, { useState } from 'react';
import { useApp } from '../store.jsx';
import { Empty, Field, Header, Icon, Sheet, Spinner } from '../ui.jsx';

const LABELS = [['Home', 'home2'], ['Work', 'briefcase'], ['Other', 'pin']];

export default function Addresses({ nav }) {
  const { t, addresses, selAddr, selectAddress, saveAddress, removeAddress, locate, toast } = useApp();
  const [edit, setEdit] = useState(null), [busy, setBusy] = useState(false), [gps, setGps] = useState(false);

  const open = a => setEdit(a ? { ...a } : { label: 'Home', text: '', note: '' });
  async function save() {
    if (!edit.text.trim()) return toast(t('errAddr'));
    setBusy(true);
    try { await saveAddress(edit); setEdit(null); } catch (_) { toast(t('errGeneric')); }
    setBusy(false);
  }
  async function pin() {
    setGps(true);
    try { const p = await locate(); setEdit(e => ({ ...e, lat: p.lat, lng: p.lng })); toast(t('pinned')); }
    catch (_) { toast(t('gpsFail')); }
    setGps(false);
  }

  return <div className="page">
    <Header title={t('myAddresses')} onBack={nav.back} />
    {!addresses.length && <Empty icon="pin" title={t('noAddress')} text={t('noAddressSub')} />}
    <div className="stack">
      {addresses.map(a => <div key={a.id} className={'addrCard' + (selAddr && selAddr.id === a.id ? ' sel' : '')}>
        <button type="button" className="acMain" onClick={() => { selectAddress(a.id); nav.back(); }}>
          <span className="acIc"><Icon n={(LABELS.find(l => l[0] === a.label) || LABELS[2])[1]} size={20} /></span>
          <span><b>{t('lbl_' + a.label)}</b><small>{a.text}</small>{a.note ? <small className="muted">{a.note}</small> : null}{a.lat != null ? <small className="muted"><Icon n="locate" size={12} /> GPS</small> : null}</span>
        </button>
        <button type="button" className="roundBtn sm" onClick={() => open(a)} aria-label={t('edit')}><Icon n="edit" size={16} /></button>
        <button type="button" className="roundBtn sm" onClick={() => removeAddress(a.id).catch(() => toast(t('errGeneric')))} aria-label={t('delete')}><Icon n="trash" size={16} /></button>
      </div>)}
    </div>
    <button type="button" className="btnSoft wide" onClick={() => open(null)} disabled={addresses.length >= 8}><Icon n="plus" size={18} />{t('addAddress')}</button>

    <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit && edit.id ? t('editAddress') : t('addAddress')}>
      {edit && <div className="sheetForm">
        <div className="chips">{LABELS.map(([k]) => <button key={k} type="button" className={'chip' + (edit.label === k ? ' on' : '')} onClick={() => setEdit({ ...edit, label: k })}>{t('lbl_' + k)}</button>)}</div>
        <Field label={t('fullAddress')} icon="pin" hint={t('addressHint')}><textarea rows={3} value={edit.text} maxLength={230} onChange={e => setEdit({ ...edit, text: e.target.value })} placeholder={t('addressPh')} /></Field>
        <Field label={t('riderNote')} icon="info"><input value={edit.note || ''} maxLength={80} onChange={e => setEdit({ ...edit, note: e.target.value })} placeholder={t('riderNotePh')} /></Field>
        <button type="button" className="btnSoft wide" onClick={pin} disabled={gps}>{gps ? <Spinner /> : <Icon n="locate" size={18} />}{edit.lat != null ? t('pinnedOk') : t('useGps')}</button>
        <button type="button" className="btnPrimary" onClick={save} disabled={busy}>{busy ? <Spinner /> : t('saveAddress')}</button>
      </div>}
    </Sheet>
  </div>;
}
