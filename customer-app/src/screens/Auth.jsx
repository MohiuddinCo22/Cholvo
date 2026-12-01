import React, { useState } from 'react';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase.js';
import { useApp } from '../store.jsx';
import { Field, Icon, Spinner } from '../ui.jsx';
import { phoneOk, toEmail } from '../util.js';
import { useBack } from '../back.js';

export default function Auth({ onDone, onClose, startSignup = false }) {
  const { t, refreshProfile, addresses, setLang, lang } = useApp();
  const [signup, setSignup] = useState(startSignup);
  const [f, setF] = useState({ name: '', phone: '', pw: '', address: '' });
  const [show, setShow] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useBack(true, onClose);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  const msg = e => {
    const c = e && e.code;
    if (c === 'auth/email-already-in-use') return t('errExists');
    if (c === 'notcustomer') return t('errNotCustomer');
    if (c === 'auth/too-many-requests') return t('errTooMany');
    if (['auth/wrong-password', 'auth/invalid-credential', 'auth/user-not-found', 'auth/invalid-email'].includes(c)) return t('errLogin');
    if (c === 'auth/network-request-failed') return t('errNet');
    return t('errGeneric');
  };

  async function submit(e) {
    e.preventDefault(); setErr('');
    const phone = f.phone.replace(/\s+/g, '');
    if (!phoneOk(phone)) return setErr(t('errPhone'));
    if (f.pw.length < 6) return setErr(t('errPw'));
    if (signup && !f.name.trim()) return setErr(t('errName'));
    setBusy(true);
    try {
      if (signup) {
        const c = await createUserWithEmailAndPassword(auth, toEmail(phone), f.pw);
        const addrText = f.address.trim().slice(0, 230);
        const list = addresses.length ? addresses : (addrText ? [{ id: 'main', label: 'Home', text: addrText }] : []);
        await setDoc(doc(db, 'customers', c.user.uid), {
          name: f.name.trim().slice(0, 120), phone, address: list[0] ? list[0].text : '', addresses: list, createdAt: serverTimestamp(),
        });
      } else {
        const c = await signInWithEmailAndPassword(auth, toEmail(phone), f.pw);
        const s = await getDoc(doc(db, 'customers', c.user.uid));
        if (!s.exists()) { await signOut(auth).catch(() => {}); throw { code: 'notcustomer' }; }
      }
      await refreshProfile();
      onDone && onDone();
    } catch (er) { setErr(msg(er)); }
    setBusy(false);
  }

  return <section className="page authPage">
    <button type="button" className="roundBtn authClose" onClick={onClose} aria-label="Close"><Icon n="x" /></button>
    <button type="button" className="langPill authLang" onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}><Icon n="globe" size={16} />{lang === 'bn' ? 'বাংলা | EN' : 'EN | বাংলা'}</button>
    <div className="authHero">
      <img src="/cholvo-logo.png" alt="Cholvo" width="72" height="72" />
      <h1>{signup ? t('createAccount') : t('welcomeBack')}</h1>
      <p>{signup ? t('signupSub') : t('loginSub')}</p>
    </div>
    <div className="seg">
      <button type="button" className={!signup ? 'on' : ''} onClick={() => { setSignup(false); setErr(''); }}>{t('login')}</button>
      <button type="button" className={signup ? 'on' : ''} onClick={() => { setSignup(true); setErr(''); }}>{t('signup')}</button>
    </div>
    <form className="authForm" onSubmit={submit} noValidate>
      {signup && <Field label={t('fullName')} icon="user"><input value={f.name} onChange={e => set('name', e.target.value)} autoComplete="name" placeholder={t('fullNamePh')} /></Field>}
      <Field label={t('mobile')} icon="phone"><input type="tel" inputMode="numeric" autoComplete="username" placeholder="01XXXXXXXXX" value={f.phone} onChange={e => set('phone', e.target.value)} /></Field>
      <Field label={t('password')} icon="lock">
        <input type={show ? 'text' : 'password'} autoComplete={signup ? 'new-password' : 'current-password'} placeholder={t('passwordPh')} value={f.pw} onChange={e => set('pw', e.target.value)} />
        <button type="button" className="eye" onClick={() => setShow(!show)} aria-label="toggle"><Icon n={show ? 'eyeOff' : 'eye'} size={18} /></button>
      </Field>
      {signup && !addresses.length && <Field label={t('addressOptional')} icon="pin"><input value={f.address} onChange={e => set('address', e.target.value)} autoComplete="street-address" placeholder={t('addressPh')} /></Field>}
      {err && <div className="err" role="alert"><Icon n="alert" size={16} />{err}</div>}
      <button className="btnPrimary" disabled={busy}>{busy ? <><Spinner />{t('wait')}</> : <>{signup ? t('createAccount') : t('login')}<Icon n="next" size={18} /></>}</button>
      {!signup && <p className="authNote">{t('forgotNote')}</p>}
    </form>
  </section>;
}
