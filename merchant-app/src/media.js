// Voice + photo helpers. Files are sent to the Cholvo website function (/api/media), which forwards them to Telegram.
import { IS_STAGING } from './firebase.js';

export const MAX_SEC = 60;
export const MAX_PHOTOS = 3;
// staging app -> staging site (Test Telegram group); production app -> live site (Live Telegram group)
export const MEDIA_API = (IS_STAGING ? 'https://dev-rider-management.cholvo.pages.dev' : 'https://cholvo.pages.dev') + '/api/media';

const LAME = 'https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js';
let lamePromise = null;
function loadLame() {
  if (window.lamejs) return Promise.resolve();
  if (!lamePromise) lamePromise = new Promise((ok, bad) => {
    const s = document.createElement('script'); s.src = LAME; s.async = true;
    s.onload = ok; s.onerror = () => { lamePromise = null; bad(new Error('lame')); };
    document.head.appendChild(s);
  });
  return lamePromise;
}

// Turns the raw recording into a small mono MP3 (plays everywhere in Telegram). Throws if anything fails.
async function toMp3(raw) {
  await loadLame();
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const buf = await ctx.decodeAudioData(await raw.arrayBuffer());
  if (ctx.close) ctx.close();
  const rate = 16000;
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const oc = new OAC(1, Math.max(1, Math.ceil(buf.duration * rate)), rate);
  const src = oc.createBufferSource(); src.buffer = buf; src.connect(oc.destination); src.start();
  const f = (await oc.startRendering()).getChannelData(0);
  const pcm = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) { const x = Math.max(-1, Math.min(1, f[i])); pcm[i] = x < 0 ? x * 0x8000 : x * 0x7FFF; }
  const enc = new window.lamejs.Mp3Encoder(1, rate, 48), parts = [];
  for (let i = 0; i < pcm.length; i += 1152) { const c = enc.encodeBuffer(pcm.subarray(i, i + 1152)); if (c.length) parts.push(c); }
  const e = enc.flush(); if (e.length) parts.push(e);
  return new Blob(parts, { type: 'audio/mpeg' });
}

// Starts recording. Returns { stop(): Promise<Blob>, cancel() }.
export async function startVoice() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) throw Object.assign(new Error('unsupported'), { code: 'unsupported' });
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)) || '';
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(res => {
    rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); res(new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' })); };
  });
  rec.start();
  return {
    stop: async () => {
      if (rec.state === 'recording') rec.stop();
      const raw = await stopped;
      if (raw.size < 1500) throw Object.assign(new Error('short'), { code: 'short' });
      try { return await toMp3(raw); } catch (_) { return raw; } // fall back to the raw recording
    },
    cancel: () => { try { rec.onstop = null; if (rec.state === 'recording') rec.stop(); } catch (_) {} stream.getTracks().forEach(t => t.stop()); },
  };
}

// Shrinks a photo to max 1280 px JPEG so uploads stay small on mobile data.
export async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.8));
  } finally { URL.revokeObjectURL(url); }
}

const mediaErr = m => Object.assign(new Error(m), { media: true });

// meta: { tn, type, phone, text, idToken, voice (Blob|null), photos (Blob[]) }
export async function uploadMedia(meta) {
  const fd = new FormData();
  fd.append('tn', meta.tn); fd.append('type', meta.type); fd.append('phone', meta.phone || ''); fd.append('text', meta.text || '');
  fd.append('idToken', meta.idToken || '');
  if (meta.voice) {
    const t = meta.voice.type || '';
    fd.append('voice', meta.voice, 'voice.' + (/mpeg/.test(t) ? 'mp3' : /mp4/.test(t) ? 'm4a' : /ogg/.test(t) ? 'ogg' : 'webm'));
  }
  (meta.photos || []).forEach((p, i) => fd.append('photo', p, 'photo' + (i + 1) + '.jpg'));
  let res, j = {};
  try { res = await fetch(MEDIA_API, { method: 'POST', body: fd }); j = await res.json().catch(() => ({})); }
  catch (_) { throw mediaErr('ভয়েস/ছবি পাঠানো যায়নি। ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন।'); }
  if (!res.ok) throw mediaErr(j.error || 'ভয়েস/ছবি পাঠানো যায়নি। আবার চেষ্টা করুন।');
}

// Menu / product photo: centre-crops to 4:3 and returns a small JPEG data URL (stored inside the menu item, same way rider photos are stored).
export const MENU_PHOTO_MAX = 120000; // characters; firestore.rules allows up to 130000
export async function shrinkMenuPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    for (const w of [720, 600, 480, 400]) {
      const h = Math.round(w * 3 / 4), c = document.createElement('canvas');
      c.width = w; c.height = h;
      const k = Math.max(w / img.width, h / img.height), sw = w / k, sh = h / k;
      c.getContext('2d').drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, w, h);
      for (const q of [0.82, 0.68, 0.55]) {
        const d = c.toDataURL('image/jpeg', q);
        if (d.length <= MENU_PHOTO_MAX) return d;
      }
    }
    throw new Error('photo too large');
  } finally { URL.revokeObjectURL(url); }
}

// Store cover photo (shown on the customer app's restaurant cards and store page): 16:9 JPEG data URL, kept small because every store card loads it.
export const STORE_PHOTO_MAX = 80000; // characters; firestore.rules allows up to 90000
export async function shrinkStorePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    for (const w of [640, 560, 480, 400, 320]) {
      const h = Math.round(w * 9 / 16), c = document.createElement('canvas');
      c.width = w; c.height = h;
      const k = Math.max(w / img.width, h / img.height), sw = w / k, sh = h / k;
      c.getContext('2d').drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, w, h);
      for (const q of [0.8, 0.66, 0.52]) {
        const d = c.toDataURL('image/jpeg', q);
        if (d.length <= STORE_PHOTO_MAX) return d;
      }
    }
    throw new Error('photo too large');
  } finally { URL.revokeObjectURL(url); }
}
