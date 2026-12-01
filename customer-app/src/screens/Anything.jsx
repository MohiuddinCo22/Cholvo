import React, { useEffect, useRef, useState } from 'react';
import { auth } from '../firebase.js';
import { useApp } from '../store.jsx';
import { Field, Header, Icon, Spinner } from '../ui.jsx';
import { MAX_PHOTOS, MAX_SEC, shrinkPhoto, startVoice, uploadMedia } from '../media.js';
import { newTN } from '../util.js';
import { routeKm, postCholvoApi } from '../api.js';
import { deliveryCharge } from '../util.js';
import PickupLocation from '../PickupLocation.jsx';

const fmtT = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');

export default function Anything({ nav, preset, mode }) {
  const { t, n, profile, refreshProfile, selAddr, addHist, toast } = useApp();
  const [tab, setTab] = useState(mode || 'text');
  const [text, setText] = useState(''), [from, setFrom] = useState('');
  const [voice, setVoice] = useState(null), [voiceUrl, setVoiceUrl] = useState(''), [rec, setRec] = useState(null), [sec, setSec] = useState(0);
  const [pickupLocation, setPickupLocation] = useState(null);
  const [photos, setPhotos] = useState([]), [busy, setBusy] = useState(false), [fee, setFee] = useState(null), [request, setRequest] = useState(null);
  const fileRef = useRef(null), timer = useRef(0), recRef = useRef(null);
  recRef.current = rec;

  useEffect(() => { setRequest(null); }, [selAddr && selAddr.text]);

  // fee preview when the person tells us where to buy from
  useEffect(() => {
    setFee(null);
    if (!from.trim() || !selAddr) return undefined;
    let live = true;
    const id = setTimeout(() => routeKm(from, selAddr.text).then(d => { if (live) setFee(deliveryCharge(d)); }).catch(() => {}), 700);
    return () => { live = false; clearTimeout(id); };
  }, [from, selAddr && selAddr.text]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { clearInterval(timer.current); if (recRef.current) recRef.current.cancel(); }, []);
  useEffect(() => { if (voice) { const u = URL.createObjectURL(voice); setVoiceUrl(u); return () => URL.revokeObjectURL(u); } setVoiceUrl(''); return undefined; }, [voice]);

  async function toggleRec() {
    if (rec) {
      clearInterval(timer.current);
      try { const b = await rec.stop(); setVoice(b); setRequest(null); } catch (e) { toast(e && e.code === 'short' ? t('voiceShort') : t('voiceFail')); }
      setRec(null); return;
    }
    try {
      const r = await startVoice();
      setRec(r); setSec(0); setVoice(null); setRequest(null);
      let s = 0;
      timer.current = setInterval(() => { s += 1; setSec(s); if (s >= MAX_SEC) { clearInterval(timer.current); r.stop().then(setVoice).catch(() => {}); setRec(null); } }, 1000);
    } catch (e) { toast(e && e.code === 'unsupported' ? t('voiceUnsupported') : t('micDenied')); }
  }

  async function pick(e) {
    const files = Array.from(e.target.files || []).slice(0, MAX_PHOTOS - photos.length);
    e.target.value = '';
    try { const out = []; for (const f of files) out.push(await shrinkPhoto(f)); setPhotos(p => [...p, ...out].slice(0, MAX_PHOTOS)); setRequest(null); }
    catch (_) { toast(t('photoFail')); }
  }

  const hasM = !!voice || photos.length > 0;
  const ready = text.trim().length > 2 || hasM;

  async function submit() {
    if (!ready) return toast(t('anythingEmpty'));
    if (!selAddr) { toast(t('needAddress')); nav.go('addresses'); return; }
    const u = auth.currentUser;
    if (!u) { nav.requireAuth(submit); return; }
    setBusy(true);
    try {
      const p = profile || await refreshProfile();
      if (!p) { setBusy(false); toast(t('errNotCustomer')); return; }
      const pending = request || { key: crypto.randomUUID(), tn: newTN() };
      setRequest(pending);
      const tn = pending.tn;
      const addr = (selAddr.text + (selAddr.note ? ' (' + selAddr.note + ')' : '') + (selAddr.lat != null ? ' | https://maps.google.com/?q=' + selAddr.lat.toFixed(5) + ',' + selAddr.lng.toFixed(5) : '')).slice(0, 300);
      const product = (text.trim() || t('seeVoicePhoto')).slice(0, 300);
      if (hasM) await uploadMedia({ tn, type: 'order', phone: p.phone, text: 'customer: ' + p.name + '\n' + product + (from.trim() ? '\nfrom: ' + from.trim() : ''), idToken: await u.getIdToken(), voice, photos });
      await postCholvoApi('/legacy/parcels', {
        type: 'order', tn, addr, product,
        ...(from.trim() ? { from: from.trim().slice(0, 300) } : {}),
        ...(pickupLocation ? { pickupLocation } : {}),
        ...(hasM ? { hasVoice: !!voice, photoCount: photos.length } : {}),
      }, pending.key);
      setRequest(null);
      addHist({ tn, kind: 'anything', title: product.slice(0, 60), total: 0, at: Date.now() });
      nav.reset('orders', { name: 'done', props: { kind: 'anything', tn } });
    } catch (e) {
      toast(e && e.media ? (e.mediaCode === 'server' && e.message ? e.message : t('mediaFail')) : e && e.code === 'permission-denied' ? t('errPerm') : t('orderFail'));
    }
    setBusy(false);
  }

  const ph = preset ? t('ph_' + preset) : t('ph_default');
  return <div className="page anything">
    <Header title={t('cat_anything')} sub={t('anythingSub')} onBack={nav.back} />
    <div className="guarantee"><Icon n="shield" size={18} />{t('receiptGuarantee')}</div>

    <div className="seg three">
      {[['voice', 'mic', t('voice')], ['photo', 'camera', t('photoList')], ['text', 'edit', t('typeText')]].map(([k, ic, l]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Icon n={ic} size={20} />{l}{(k === 'voice' && voice) || (k === 'photo' && photos.length) ? <i className="dot" /> : null}</button>)}
    </div>

    {tab === 'voice' && <div className="card voiceCard">
      <button type="button" className={'micBig' + (rec ? ' rec' : '')} onClick={toggleRec} aria-label={rec ? t('stop') : t('record')}><Icon n={rec ? 'stop' : 'mic'} size={34} /></button>
      <b>{rec ? t('recording') + ' ' + fmtT(sec) : t('tapToSpeak')}</b>
      <small>{t('voiceHint', { s: MAX_SEC })}</small>
      {voice && !rec && <div className="voiceDone"><audio controls src={voiceUrl} preload="metadata" /><button type="button" className="roundBtn sm" onClick={() => { setVoice(null); setRequest(null); }} aria-label={t('delete')}><Icon n="trash" size={16} /></button></div>}
    </div>}

    {tab === 'photo' && <div className="card">
      <div className="photoRow">
        {photos.map((p, i) => <span key={i} className="thumb"><img src={URL.createObjectURL(p)} alt="" onLoad={e => URL.revokeObjectURL(e.target.src)} /><button type="button" onClick={() => (setPhotos(photos.filter((_, j) => j !== i)), setRequest(null))} aria-label={t('delete')}><Icon n="x" size={14} /></button></span>)}
        {photos.length < MAX_PHOTOS && <button type="button" className="thumb add" onClick={() => fileRef.current && fileRef.current.click()}><Icon n="camera" size={24} /><small>{t('addPhoto')}</small></button>}
      </div>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={pick} />
      <small className="muted">{t('photoHint', { m: MAX_PHOTOS })}</small>
    </div>}

    {tab === 'text' && <div className="card"><Field label={t('whatNeed')} icon="edit"><textarea rows={4} value={text} maxLength={300} onChange={e => { setRequest(null); setText(e.target.value); }} placeholder={ph} /></Field></div>}

    {tab !== 'text' && <div className="card"><Field label={t('moreDetails')} icon="edit"><textarea rows={2} value={text} maxLength={300} onChange={e => { setRequest(null); setText(e.target.value); }} placeholder={t('moreDetailsPh')} /></Field></div>}

    <div className="card">
      <Field label={t('buyFrom')} icon="store" hint={t('buyFromHint')}><input value={from} maxLength={200} onChange={e => { setRequest(null); setFrom(e.target.value); }} placeholder={t('buyFromPh')} /></Field>
      {from.trim().length > 2 && <PickupLocation value={pickupLocation} onChange={v => { setPickupLocation(v); setRequest(null); }} />}
      <div className="cardHead tight"><h4><Icon n="pin" size={18} />{t('deliveryAddress')}</h4><button type="button" className="linkBtn" onClick={() => nav.go('addresses')}>{selAddr ? t('change') : t('add')}</button></div>
      {selAddr ? <p className="addrText"><b>{t('lbl_' + selAddr.label)}</b>{selAddr.text}</p> : <p className="sub">{t('needAddress')}</p>}
    </div>

    <div className="card bill">
      <div className="row"><span>{t('conciergeFee')}</span><b>{fee != null ? '৳' + n(fee) : t('fromFee', { n: n(80) })}</b></div>
      <div className="row"><span>{t('itemAmount')}</span><b>{t('actualReceipt')}</b></div>
      <p className="sub"><Icon n="phone" size={14} /> {t('priceCall')}</p>
    </div>

    <div className="stickyAct">
      <button type="button" className="btnPrimary" disabled={busy} onClick={submit}>{busy ? <><Spinner />{t('wait')}</> : <>{t('requestConcierge')}<Icon n="next" size={18} /></>}</button>
    </div>
  </div>;
}
