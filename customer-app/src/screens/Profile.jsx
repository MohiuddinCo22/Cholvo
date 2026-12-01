import React from 'react';
import { useApp } from '../store.jsx';
import { Icon, Sheet } from '../ui.jsx';
import { useSupport } from '../data.js';
import { APP_VERSION, API_BASE, PRIVACY_URL } from '../config.js';
import { IS_STAGING } from '../firebase.js';
import { Avatar } from './common.jsx';

export default function Profile({ nav }) {
  const { t, lang, setLang, user, profile, logout, addresses } = useApp();
  const support = useSupport();
  const [out, setOut] = React.useState(false);
  const Row = ({ icon, label, sub, onClick, href, right }) => {
    const body = <><span className="rowIc"><Icon n={icon} size={20} /></span><span className="rowTx"><b>{label}</b>{sub ? <small>{sub}</small> : null}</span>{right || <Icon n="right" size={18} />}</>;
    return href ? <a className="row2" href={href}>{body}</a> : <button type="button" className="row2" onClick={onClick}>{body}</button>;
  };
  return <div className="page">
    <div className="pageHead"><h2>{t('profile')}</h2></div>
    {user && profile
      ? <div className="profileCard"><Avatar name={profile.name} size={60} /><div><b>{profile.name}</b><small>{profile.phone}</small></div></div>
      : <div className="profileCard guest"><Avatar name="C" size={60} icon="user" /><div><b>{t('guest')}</b><small>{t('guestSub')}</small></div><button type="button" className="btnPrimary slim" onClick={() => nav.requireAuth(() => {})}>{t('login')}</button></div>}

    <div className="listCard">
      <Row icon="pin" label={t('myAddresses')} sub={addresses.length ? t('nSaved', { n: addresses.length }) : t('noAddress')} onClick={() => nav.go('addresses')} />
      <Row icon="receipt" label={t('orders')} onClick={() => nav.setTab('orders')} />
      <Row icon="globe" label={t('language')} sub={lang === 'bn' ? 'বাংলা' : 'English'} onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')} right={<span className="langPill">{lang === 'bn' ? 'EN' : 'বাংলা'}</span>} />
    </div>
    <div className="listCard">
      <Row icon="help" label={t('helpSupport')} sub={support.phone || t('supportLogin')} href={support.phone ? 'tel:' + support.phone : undefined} onClick={support.phone ? undefined : () => nav.requireAuth(() => {})} />
      {support.whatsapp ? <Row icon="chat" label="WhatsApp" href={'https://wa.me/' + String(support.whatsapp).replace(/[^0-9]/g, '')} /> : null}
      <Row icon="shield" label={t('privacy')} href={PRIVACY_URL} />
    </div>
    <div className="listCard">
      <Row icon="store" label={t('partnerMerchant')} sub={t('partnerMerchantSub')} href={API_BASE + '/merchant-download/'} />
      <Row icon="bike" label={t('partnerRider')} sub={t('partnerRiderSub')} href={API_BASE + '/rider-download/'} />
    </div>
    {user && <button type="button" className="btnDanger wide" onClick={() => setOut(true)}><Icon n="logout" size={18} />{t('logout')}</button>}
    <p className="ver">Cholvo v{APP_VERSION}{IS_STAGING ? ' · staging' : ''}</p>

    <Sheet open={out} onClose={() => setOut(false)} title={t('logoutQ')}>
      <div className="sheetBtns"><button type="button" className="btnSoft" onClick={() => setOut(false)}>{t('cancel')}</button><button type="button" className="btnDanger" onClick={() => { setOut(false); logout(); }}>{t('logout')}</button></div>
    </Sheet>
  </div>;
}
