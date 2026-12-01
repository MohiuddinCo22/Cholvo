import React, { useEffect, useRef, useState } from 'react';
import { MAX_PHOTOS, MAX_SEC, shrinkPhoto, startVoice } from './media.js';
import { Icon } from './ui.jsx';

const fmt = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');

// Lets the merchant add one voice message and up to 3 photos. Reports { voice: Blob|null, photos: Blob[] } through onChange.
export default function MediaPicker({ onChange }) {
  const [recording, setRecording] = useState(false), [sec, setSec] = useState(0), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const [voice, setVoice] = useState(null), [voiceUrl, setVoiceUrl] = useState(''), [photos, setPhotos] = useState([]);
  const rec = useRef(null), timer = useRef(null), fileRef = useRef(null), secRef = useRef(0);

  useEffect(() => { onChange({ voice, photos: photos.map(p => p.blob) }); }, [voice, photos, onChange]);
  useEffect(() => () => { clearInterval(timer.current); if (rec.current) rec.current.cancel(); }, []);

  async function stop() {
    clearInterval(timer.current); setRecording(false); setBusy(true); setMsg('প্রস্তুত করা হচ্ছে…');
    try {
      const b = await rec.current.stop(); rec.current = null;
      if (b.size > 3.8 * 1024 * 1024) { setMsg('রেকর্ডিং অনেক বড়। ১ মিনিটের মধ্যে রাখুন।'); }
      else { if (voiceUrl) URL.revokeObjectURL(voiceUrl); setVoiceUrl(URL.createObjectURL(b)); setVoice(b); setMsg('ভয়েস প্রস্তুত (' + fmt(Math.max(1, secRef.current)) + ')'); }
    } catch (e) { rec.current = null; setMsg(e.code === 'short' ? 'রেকর্ডিং খুব ছোট। আবার চেষ্টা করুন।' : 'রেকর্ডিং সংরক্ষণ করা যায়নি।'); }
    setBusy(false);
  }
  async function start() {
    if (busy) return; setMsg('');
    try { rec.current = await startVoice(); }
    catch (e) { setMsg(e.code === 'unsupported' ? 'এই ফোনে ভয়েস রেকর্ড করা যাচ্ছে না। লিখে জানান বা ছবি দিন।' : 'মাইক্রোফোনের অনুমতি দেওয়া হয়নি। ফোনের Settings → Apps → Cholvo Merchant → Permissions থেকে Microphone চালু করুন।'); return; }
    secRef.current = 0; setSec(0); setRecording(true); setMsg('রেকর্ড হচ্ছে… বলুন (সর্বোচ্চ ১ মিনিট)');
    timer.current = setInterval(() => { secRef.current += 1; setSec(secRef.current); if (secRef.current >= MAX_SEC) stop(); }, 1000);
  }
  function delVoice() { if (voiceUrl) URL.revokeObjectURL(voiceUrl); setVoiceUrl(''); setVoice(null); setMsg(''); }
  async function pick(e) {
    const list = Array.from(e.target.files || []).slice(0, MAX_PHOTOS - photos.length); e.target.value = '';
    const add = [];
    for (const f of list) { try { const b = await shrinkPhoto(f); if (b && b.size <= 3.8 * 1024 * 1024) add.push({ blob: b, url: URL.createObjectURL(b) }); } catch (_) { setMsg('একটি ছবি পড়া যায়নি।'); } }
    if (add.length) setPhotos(p => [...p, ...add]);
  }
  function delPhoto(i) { setPhotos(p => { URL.revokeObjectURL(p[i].url); return p.filter((_, k) => k !== i); }); }

  return <div className="card media">
    <div className="mediaHead"><span className="mediaIc"><Icon n="mic" size={20} /></span><div><b>কথা বলে বা ছবি দিয়ে জানান</b><small>ঐচ্ছিক · লিখতে সময় না থাকলে সহজ উপায়</small></div></div>

    <div className={'voiceCard' + (recording ? ' rec' : '') + (voice ? ' has' : '')}>
      <button type="button" className={'micBtn' + (recording ? ' rec' : '')} disabled={busy} onClick={recording ? stop : start} aria-label={recording ? 'থামান' : 'ভয়েস রেকর্ড'}>
        <Icon n={recording ? 'stop' : 'mic'} size={22} />
      </button>
      <div className="voiceBody">
        {recording
          ? <><div className="wave" aria-hidden="true">{Array.from({ length: 22 }, (_, k) => <i key={k} style={{ animationDelay: (k % 7) * 0.09 + 's' }} />)}</div><small className="timer">{fmt(sec)} / {fmt(MAX_SEC)}</small></>
          : <><b>{voice ? 'ভয়েস প্রস্তুত' : 'ভয়েস রেকর্ড'}</b><small>{voice ? 'নিচে শুনে নিন' : 'সর্বোচ্চ ১ মিনিট'}</small></>}
      </div>
      {voice && !recording && <button type="button" className="roundBtn danger" onClick={delVoice} aria-label="ভয়েস মুছুন"><Icon n="trash" size={18} /></button>}
    </div>
    {voice && voiceUrl && <audio controls src={voiceUrl} />}
    {msg && <small className="mediaMsg">{msg}</small>}

    <div className="photoRow">
      <button type="button" className="addPhoto" disabled={photos.length >= MAX_PHOTOS} onClick={() => fileRef.current.click()}><Icon n="camera" size={22} /><small>{photos.length}/{MAX_PHOTOS}</small></button>
      {photos.map((p, i) => <div className="mthumb" key={p.url}><img src={p.url} alt={'ছবি ' + (i + 1)} /><button type="button" aria-label="ছবি মুছুন" onClick={() => delPhoto(i)}><Icon n="x" size={12} sw={3} /></button></div>)}
      {!photos.length && <small className="photoHint">ছবি যোগ করুন (সর্বোচ্চ {MAX_PHOTOS}টি)</small>}
    </div>
    <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={pick} />
    <small className="mediaHint"><Icon n="info" size={15} />ভয়েস বা ছবি দিলে উপরের বাকি সব ঘর ধূসর হয়ে বন্ধ থাকবে, শুধু Vendor ফোন নম্বর লাগবে। লিখে জানাতে চাইলে ভয়েস/ছবি মুছে দিন।</small>
  </div>;
}
