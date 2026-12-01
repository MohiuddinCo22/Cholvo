import React, { useEffect, useState } from 'react';
import { browserLocalPersistence, browserSessionPersistence, createUserWithEmailAndPassword, setPersistence, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth } from './firebase.js';
import { getMyRiderProfile, registerRider, submitRiderKyc, uploadRiderKycImage } from './riderApi.js';
import { LANGS, setLang, useLang } from './i18n.js';
import { DISTRICTS, DOC_TYPES, PRIVACY_URL, RELATIONS, VEHICLES, ZONES } from './config.js';
import { toJpeg } from './imgs.js';
import { PHONE_RE, api, phoneToEmail } from './util.js';
import './strings.js';
import './strings2.js';

const lsGet = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
const lsDel = k => { try { localStorage.removeItem(k); } catch (_) {} };

function LangRow() {
  const { lang } = useLang();
  return <div className="lgLang" role="group">{LANGS.map(l => <button key={l.code} type="button" className={lang === l.code ? 'on' : ''} onClick={() => setLang(l.code)}>{l.name}</button>)}</div>;
}

const Ico = {
  phone: <svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.6"/><path d="M11 18.2h2"/></svg>,
  lock: <svg viewBox="0 0 24 24"><rect x="4.5" y="10.5" width="15" height="10" rx="2.8"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>,
  key: <svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4"/><path d="m11 12 8-8m-3 3 2.5 2.5"/></svg>,
  eye: <svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>,
  eyeOff: <svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.5 6.6C3.9 8.3 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.4 4.5-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>,
  arrow: <svg viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>,
  back: <svg viewBox="0 0 24 24"><path d="M19 12H5m6-6-6 6 6 6"/></svg>,
};

// Field with a leading icon (and optional show/hide for passwords)
function Field({ icon, pw, ...p }) {
  const { t } = useLang();
  const [show, setShow] = useState(false);
  return <label className="lgField"><span className="lgIco">{Ico[icon]}</span>
    <input {...p} type={pw ? (show ? 'text' : 'password') : p.type} />
    {pw && <button type="button" className="lgEye" aria-label={show ? t('hidePw') : t('showPw')} onClick={() => setShow(v => !v)}>{show ? Ico.eyeOff : Ico.eye}</button>}
  </label>;
}

function AuthShell({ onSubmit, children, back }) {
  return <main className="lg"><i className="lgBlob a" /><i className="lgBlob b" />
    <div className="lgTop">{back ? <button type="button" className="lgBack" onClick={back} aria-label="Back">{Ico.back}</button> : <span />}<LangRow /></div>
    <form className="lgForm" onSubmit={onSubmit}>{children}</form>
    <small className="lgFoot">Everything Moves With Cholvo</small>
  </main>;
}

// ---- login -------------------------------------------------------------
function Login({ go }) {
  const { t } = useLang();
  const [phone, setPhone] = useState(lsGet('rdRemPhone') || '');
  const [pw, setPw] = useState('');
  const [rem, setRem] = useState(lsGet('rdRem') !== '0');
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('');
    const p = phone.replace(/\s+/g, '');
    try {
      // "Remember me" ticked: stay signed in after the app is closed. Not ticked: sign in again next time.
      await setPersistence(auth, rem ? browserLocalPersistence : browserSessionPersistence);
      await signInWithEmailAndPassword(auth, phoneToEmail(p), pw);
      if (rem) { lsSet('rdRem', '1'); lsSet('rdRemPhone', p); } else { lsSet('rdRem', '0'); lsDel('rdRemPhone'); }
    } catch (ex) {
      const c = (ex && ex.code) || '';
      setErr(c === 'auth/too-many-requests' ? t('tooMany') : ['auth/wrong-password', 'auth/invalid-credential', 'auth/user-not-found', 'auth/invalid-email'].includes(c) ? t('badLogin') : t('loginFail'));
    }
    setBusy(false);
  }

  return <AuthShell onSubmit={submit}>
    <img className="lgLogo" src="/cholvo-logo.jpg" alt="Cholvo" />
    <h1>{t('welcomeBack')}</h1><p className="lgSub">{t('loginHint')}</p>
    <Field icon="phone" type="tel" inputMode="numeric" autoComplete="username" placeholder={t('phone')} value={phone} onChange={e => setPhone(e.target.value)} required />
    <Field icon="lock" pw autoComplete="current-password" placeholder={t('password')} value={pw} onChange={e => setPw(e.target.value)} required />
    <div className="lgRow">
      <label className="lgCheck"><input type="checkbox" checked={rem} onChange={e => setRem(e.target.checked)} /><span className="box" />{t('rem')}</label>
      <button type="button" className="lgLink" onClick={() => go('forgot')}>{t('forgot')}</button>
    </div>
    {err && <div className="lgErr" role="alert">{err}</div>}
    <button className="lgBtn" disabled={busy}>{busy ? <span className="lgSpin" /> : <>{t('signIn')}{Ico.arrow}</>}</button>
    <div className="lgOr"><span>{t('newHere')}</span></div>
    <button type="button" className="lgBtn ghost" onClick={() => go('register')}>{t('createAcc')}</button>
  </AuthShell>;
}

// ---- forgot password: phone -> code by SMS -> new password ---------------------
function Forgot({ go }) {
  const { t } = useLang();
  const [step, setStep] = useState(1);
  const [phone, setPhone] = useState(lsGet('rdRemPhone') || ''), [code, setCode] = useState(''), [p1, setP1] = useState(''), [p2, setP2] = useState('');
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [info, setInfo] = useState(''), [devCode, setDevCode] = useState(''), [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const id = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const msg = r => { const k = 'fp.' + (r && r.code ? r.code : 'other'), v = t(k); return v === k ? t('fp.other') : v; };
  const clean = phone.replace(/\s+/g, '');

  async function send(e) {
    e && e.preventDefault();
    if (!PHONE_RE.test(clean)) { setErr(t('badPhone')); return; }
    setBusy(true); setErr(''); setInfo('');
    try {
      const r = await api('/api/rider-otp', { action: 'send', phone: clean });
      if (r.ok) { setStep(2); setWait(60); setDevCode(r.devCode || ''); }
      else { setErr(msg(r)); if (r.code === 'rate_limited' && r.wait) setWait(r.wait); }
    } catch (_) { setErr(t('fp.net')); }
    setBusy(false);
  }

  async function reset(e) {
    e.preventDefault(); setErr('');
    if (p1.length < 6) { setErr(t('pwShort')); return; }
    if (p1 !== p2) { setErr(t('pwMismatch')); return; }
    setBusy(true);
    try {
      const r = await api('/api/rider-otp', { action: 'reset', phone: clean, code: code.trim(), password: p1 });
      if (r.ok) { lsSet('rdPwDone', '1'); go('login'); } else setErr(msg(r));
    } catch (_) { setErr(t('fp.net')); }
    setBusy(false);
  }

  return <AuthShell onSubmit={step === 1 ? send : reset} back={() => go('login')}>
    <img className="lgLogo sm" src="/cholvo-logo.jpg" alt="Cholvo" />
    <h1>{t('fpTitle')}</h1>
    {step === 1 ? <>
      <p className="lgSub">{t('fpSub')}</p>
      <Field icon="phone" type="tel" inputMode="numeric" placeholder={t('phone')} value={phone} onChange={e => setPhone(e.target.value)} required />
      {err && <div className="lgErr">{err}</div>}
      <button className="lgBtn" disabled={busy}>{busy ? <span className="lgSpin" /> : t('sendCode')}</button>
    </> : <>
      <p className="lgSub">{t('codeSentTo')} {clean}</p>
      {devCode && <div className="lgOk">{t('testCode')}: <b>{devCode}</b></div>}
      <Field icon="key" type="text" inputMode="numeric" maxLength={6} placeholder={t('codePh')} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} required />
      <Field icon="lock" pw placeholder={t('newPw')} value={p1} onChange={e => setP1(e.target.value)} autoComplete="new-password" required />
      <Field icon="lock" pw placeholder={t('confirmPw')} value={p2} onChange={e => setP2(e.target.value)} autoComplete="new-password" required />
      {err && <div className="lgErr">{err}</div>}
      {info && <div className="lgOk">{info}</div>}
      <button className="lgBtn" disabled={busy}>{busy ? <span className="lgSpin" /> : t('setNewPw')}</button>
      <button type="button" className="lgBtn ghost" disabled={busy || wait > 0} onClick={send}>{wait > 0 ? t('resendIn') + ' ' + wait + 's' : t('resend')}</button>
    </>}
    <button type="button" className="lgLink center" onClick={() => go('login')}>{t('backLogin')}</button>
  </AuthShell>;
}

// ---- register ----------------------------------------------------------------
const age = d => {
  const b = new Date(d), n = new Date();
  if (isNaN(b)) return -1;
  let a = n.getFullYear() - b.getFullYear();
  const m = n.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && n.getDate() < b.getDate())) a--;
  return a;
};

function ImgField({ k, value, onChange, thumb, capture, required }) {
  const { t } = useLang();
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  async function pick(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type)) { setErr(t('r.notImage')); return; }
    setBusy(true); setErr('');
    try { onChange(await (thumb ? toJpeg(file, 320, 0.7, 60000) : toJpeg(file, 1100, 0.7, 380000))); }
    catch (_) { setErr(t('r.imgFail')); }
    setBusy(false);
  }
  return <div className="imgField">
    <span className="fieldLabel">{t('r.f.' + k)}{required ? ' *' : ''}</span>
    <div className={'imgBox' + (thumb ? ' round' : '')}>{value ? <img src={value} alt="" /> : <span>{busy ? '…' : '🖼️'}</span>}</div>
    <div className="rowBtns">
      <label className="linkAct">📁 {t('r.upload')}<input type="file" accept="image/*" hidden onChange={pick} /></label>
      <label className="linkAct">📷 {t('r.camera')}<input type="file" accept="image/*" capture={capture || 'environment'} hidden onChange={pick} /></label>
    </div>
    {err && <div className="err">{err}</div>}
  </div>;
}

function Register({ go, hold }) {
  const { t } = useLang();
  const [f, setF] = useState({ gender: '', docType: 'NID', city: '', zone: '', vehicleType: '', nomineeRelation: '' });
  const [im, setIm] = useState({});
  const [same, setSame] = useState(false), [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const set = k => e => setF(o => ({ ...o, [k]: e.target.value }));
  const setImg = k => v => setIm(o => ({ ...o, [k]: v }));
  const zones = ZONES[f.city] || [];
  const closed = !!f.city && zones.length === 0;
  const perm = same ? f.presentAddress : f.permanentAddress;

  function validate() {
    const needText = ['firstName', 'lastName', 'gender', 'phone', 'password', 'confirm', 'docType', 'docNumber', 'dob', 'presentAddress', 'city', 'zone', 'vehicleType', 'nomineeName', 'nomineePhone', 'nomineeNid', 'nomineeRelation'];
    const miss = k => !String(f[k] || '').trim();
    for (const k of needText.slice(0, 5)) if (miss(k)) return t('r.req') + ' ' + t('r.f.' + k);
    if (!PHONE_RE.test(f.phone.replace(/\s+/g, ''))) return t('badPhone');
    if (!im.photo) return t('r.req') + ' ' + t('r.f.photo');
    if (!auth.currentUser && f.password.length < 6) return t('pwShort');
    if (!auth.currentUser && f.password !== f.confirm) return t('pwMismatch');
    for (const k of needText.slice(5)) if (miss(k)) return t('r.req') + ' ' + t('r.f.' + k);
    if (!String(perm || '').trim()) return t('r.req') + ' ' + t('r.f.permanentAddress');
    if (!im.nidFront) return t('r.req') + ' ' + t('r.f.nidFront');
    if (f.docType === 'NID' && !im.nidBack) return t('r.req') + ' ' + t('r.f.nidBack');
    if (!im.utility) return t('r.req') + ' ' + t('r.f.utility');
    if (!im.nomFront) return t('r.req') + ' ' + t('r.f.nomFront');
    if (!im.nomBack) return t('r.req') + ' ' + t('r.f.nomBack');
    if (!PHONE_RE.test(f.nomineePhone.replace(/\s+/g, ''))) return t('r.f.nomineePhone') + ': ' + t('badPhone');
    const a = age(f.dob);
    if (a < 18 || a > 75) return t('r.age');
    if (closed) return t('r.noZone');
    if (!accept) return t('r.mustAccept');
    return '';
  }

  async function submit(e) {
    e.preventDefault();
    const bad = validate();
    if (bad) { setErr(bad); setTimeout(() => { const el = document.getElementById('regErr'); el && el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 30); return; }
    setBusy(true); setErr(''); hold(true);
    const phone = f.phone.replace(/\s+/g, ''), email = phoneToEmail(phone);
    try {
      let user = auth.currentUser;
      if (!user) {
        await setPersistence(auth, browserLocalPersistence);
        try { user = (await createUserWithEmailAndPassword(auth, email, f.password)).user; }
        catch (ex) {
          if (ex && ex.code === 'auth/email-already-in-use') user = (await signInWithEmailAndPassword(auth, email, f.password)).user;
          else throw ex;
        }
      }

      let profile = null;
      try { profile = (await getMyRiderProfile()).rider; }
      catch (ex) { if (ex.status !== 404) throw ex; }

      if (profile && ['verification_submitted', 'active', 'suspended'].includes(profile.status)) {
        hold(false); setBusy(false); return;
      }

      if (!profile) {
        const vehicleType = f.vehicleType === 'Cycle' ? 'bicycle' : f.vehicleType === 'Bike' || f.vehicleType === 'E-bike' ? 'motorcycle' : 'other';
        const cityId = f.city.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
        const profileData = {
          firstName: f.firstName.trim(), lastName: f.lastName.trim(), gender: f.gender, dob: f.dob,
          docType: f.docType, docNumber: f.docNumber.trim(), presentAddress: f.presentAddress.trim(),
          permanentAddress: String(perm).trim(), city: f.city, zone: f.zone,
          nomineeName: f.nomineeName.trim(), nomineePhone: f.nomineePhone.replace(/\s+/g, ''),
          nomineeNid: f.nomineeNid.trim(), nomineeRelation: f.nomineeRelation,
          ...(String(f.email || '').trim() ? { email: f.email.trim() } : {}),
          ...(String(f.licenseNo || '').trim() ? { licenseNo: f.licenseNo.trim() } : {}),
          ...(String(f.referralCode || '').trim() ? { referralCode: f.referralCode.trim() } : {})
        };
        await registerRider({
          displayName: (f.firstName.trim() + ' ' + f.lastName.trim()).trim(), phone,
          cityId, vehicleType, ...(String(f.vehicleNumber || '').trim() ? { vehicleNumber: f.vehicleNumber.trim() } : {}),
          profile: profileData
        });
      } else if (!['pending_verification', 'rejected'].includes(profile.status)) {
        throw Object.assign(new Error('exists'), { code: 'app/exists' });
      }

      const docs = [];
      const upload = async (key, type) => {
        if (!im[key]) return;
        const storagePath = await uploadRiderKycImage(user.uid, key, im[key]);
        docs.push({ type, storagePath });
      };
      await upload('photo', 'profile_photo');
      await upload('nidFront', f.docType === 'NID' ? 'national_id' : 'other');
      await upload('nidBack', f.docType === 'NID' ? 'national_id' : 'other');
      await upload('utility', 'other');
      await upload('nomFront', 'other');
      await upload('nomBack', 'other');
      await submitRiderKyc(docs);
      hold(false);               // backend has accepted KYC; app now shows approval pending
    } catch (ex) {
      const c = (ex && ex.code) || '';
      setErr(c === 'app/exists' || c === 'auth/invalid-credential' || c === 'auth/wrong-password' ? t('r.exists')
        : c === 'permission-denied' ? t('r.denied') : c === 'auth/network-request-failed' ? t('r.net') : t('r.fail'));
      setBusy(false);
      if (!auth.currentUser) hold(false);   // nothing was created: do not keep the sign-in screen locked
    }
  }

  async function leave() { try { await signOut(auth); } catch (_) {} hold(false); go('login'); }

  // plain functions (not components), so an input keeps its focus while the person types
  const sel = (k, list) => <select value={f[k]} onChange={set(k)} aria-label={t('r.f.' + k)}>
    <option value="">{t('r.f.' + k)}</option>{list.map(v => <option key={v} value={v}>{v}</option>)}</select>;
  const txt = (k, p) => <input key={k} type="text" placeholder={t('r.f.' + k)} value={f[k] || ''} onChange={set(k)} aria-label={t('r.f.' + k)} {...(p || {})} />;

  return <main className="loginScreen regScreen"><form className="login wide" onSubmit={submit} noValidate>
    <img className="loginLogo" src="/cholvo-logo.jpg" alt="Cholvo" />
    <h1>{t('regTitle')}</h1><p className="sub">{t('regSub')}</p>

    <h3 className="secHead">{t('r.s.you')}</h3>
    <ImgField k="photo" value={im.photo} onChange={setImg('photo')} thumb capture="user" required />
    {txt("firstName", { autoComplete: "given-name" })}{txt("lastName", { autoComplete: "family-name" })}
    <select value={f.gender} onChange={set('gender')} aria-label={t('r.f.gender')}>
      <option value="">{t('r.f.gender')}</option><option value="Male">{t('r.male')}</option><option value="Female">{t('r.female')}</option><option value="Other">{t('r.other')}</option></select>
    {txt("phone", { type: "tel", inputMode: "numeric", maxLength: 11 })}
    {txt("email", { type: "email" })}
    {!auth.currentUser && <><h3 className="secHead">{t('r.s.login')}</h3>
      {txt("password", { type: "password", autoComplete: "new-password" })}{txt("confirm", { type: "password", autoComplete: "new-password" })}</>}

    <h3 className="secHead">{t('r.s.doc')}</h3>
    {sel("docType", DOC_TYPES)}
    {txt("docNumber")}
    <ImgField k="nidFront" value={im.nidFront} onChange={setImg('nidFront')} required />
    <ImgField k="nidBack" value={im.nidBack} onChange={setImg('nidBack')} required={f.docType === 'NID'} />
    <label className="fieldLabel">{t('r.f.dob')} *<input type="date" value={f.dob || ''} onChange={set('dob')} max={new Date().toISOString().slice(0, 10)} /></label>

    <h3 className="secHead">{t('r.s.addr')}</h3>
    <textarea rows={2} placeholder={t('r.f.presentAddress')} value={f.presentAddress || ''} onChange={set('presentAddress')} aria-label={t('r.f.presentAddress')} />
    <label className="check"><input type="checkbox" checked={same} onChange={e => setSame(e.target.checked)} /> {t('r.sameAddr')}</label>
    {!same && <textarea rows={2} placeholder={t('r.f.permanentAddress')} value={f.permanentAddress || ''} onChange={set('permanentAddress')} aria-label={t('r.f.permanentAddress')} />}
    <ImgField k="utility" value={im.utility} onChange={setImg('utility')} required />

    <h3 className="secHead">{t('r.s.area')}</h3>
    <select value={f.city} onChange={e => setF(o => ({ ...o, city: e.target.value, zone: '' }))} aria-label={t('r.f.city')}>
      <option value="">{t('r.f.city')}</option>{DISTRICTS.map(v => <option key={v} value={v}>{v}</option>)}</select>
    <select value={f.zone} onChange={set('zone')} disabled={!zones.length} aria-label={t('r.f.zone')}>
      <option value="">{t('r.f.zone')}</option>{zones.map(v => <option key={v} value={v}>{v}</option>)}</select>
    {closed && <div className="err">{t('r.noZone')}</div>}

    <h3 className="secHead">{t('r.s.vehicle')}</h3>
    <div className="chips">{VEHICLES.map(v => <button key={v} type="button" className={'chip' + (f.vehicleType === v ? ' on' : '')} onClick={() => setF(o => ({ ...o, vehicleType: v }))}>{t('r.v' + v)}</button>)}</div>
    {(f.vehicleType === 'Bike' || f.vehicleType === 'E-bike') && <>{txt("vehicleNumber")}{txt("licenseNo")}</>}

    <h3 className="secHead">{t('r.s.nominee')}</h3>
    {txt("nomineeName")}{txt("nomineePhone", { type: "tel", inputMode: "numeric", maxLength: 11 })}{txt("nomineeNid")}
    <ImgField k="nomFront" value={im.nomFront} onChange={setImg('nomFront')} required />
    <ImgField k="nomBack" value={im.nomBack} onChange={setImg('nomBack')} required />
    {sel("nomineeRelation", RELATIONS)}

    <h3 className="secHead">{t('r.s.other')}</h3>
    {txt("referralCode")}
    <label className="check"><input type="checkbox" checked={accept} onChange={e => setAccept(e.target.checked)} /> <span>{t('r.accept')} <a href={PRIVACY_URL} target="_blank" rel="noreferrer">{t('r.privacy')}</a></span></label>

    {err && <div className="err" id="regErr">{err}</div>}
    <button disabled={busy}>{busy ? t('wait') : t('r.submit')}</button>
    <button type="button" className="linkBtn" onClick={leave}>{t('haveAcc')}</button>
  </form></main>;
}

// ---- the signed-out part of the app --------------------------------------------------
export default function AuthFlow({ hold, initialScreen = 'login' }) {
  const [screen, setScreen] = useState(initialScreen);
  useEffect(() => { if (initialScreen === 'register') setScreen('register'); }, [initialScreen]);
  const { t } = useLang();
  const done = screen === 'login' && lsGet('rdPwDone') === '1';
  useEffect(() => { if (done) { const id = setTimeout(() => lsDel('rdPwDone'), 8000); return () => clearTimeout(id); } return undefined; }, [done]);
  if (screen === 'register') return <Register go={setScreen} hold={hold} />;
  if (screen === 'forgot') return <Forgot go={setScreen} />;
  return <>{done && <div className="success toastTop">{t('pwDone')}</div>}<Login go={setScreen} /></>;
}
