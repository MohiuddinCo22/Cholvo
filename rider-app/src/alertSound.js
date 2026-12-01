// New-order alert: loops until stopAlert(). Uses /new-order.mp3 when it exists (put your sound in notification-sound/order_alert.mp3,
// the build copies it here and into the phone's notification channel). Without it a built-in ring tone is used.
let audio = null, ring = null, vib = null, ctx = null;

function synthRing() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = ctx || new AC();
    const play = () => {
      [0, 0.22, 0.44].forEach((d, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = i === 1 ? 1175 : 880;
        g.gain.setValueAtTime(0.0001, ctx.currentTime + d);
        g.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + d + 0.2);
        o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.22);
      });
    };
    play(); ring = setInterval(play, 1400);
  } catch (_) { /* no audio available */ }
}

export function startAlert() {
  stopAlert();
  let a = null;
  try {
    a = new Audio('/new-order.mp3');
    audio = a;
    a.loop = true; a.volume = 1;
    // only the CURRENT sound may start the built-in ring (an old, stopped sound must never restart it)
    a.onerror = () => { if (audio === a) { audio = null; if (!ring) synthRing(); } };
    const p = a.play();
    if (p && p.catch) p.catch(() => { if (audio === a) { audio = null; if (!ring) synthRing(); } });
  } catch (_) { audio = null; if (!ring) synthRing(); }
  const buzz = () => { try { navigator.vibrate && navigator.vibrate([500, 250, 500]); } catch (_) {} };
  buzz(); vib = setInterval(buzz, 2000);
}

export function stopAlert() {
  if (audio) {
    const a = audio; audio = null;
    a.onerror = null;   // clearing the source below raises an error event; it must not start the built-in ring
    try { a.pause(); a.removeAttribute('src'); a.load(); } catch (_) {}
  }
  if (ring) { clearInterval(ring); ring = null; }
  if (vib) { clearInterval(vib); vib = null; try { navigator.vibrate && navigator.vibrate(0); } catch (_) {} }
}

// one short play
export function playOnce(ms = 2500) { startAlert(); setTimeout(stopAlert, ms); }

// Diagnostics: plays the order sound and listens with the microphone to hear whether it really came out of the speaker.
// Only the loudness is measured - nothing is recorded or saved.
// Resolves true (heard), false (microphone worked but nothing was heard) or null (microphone not available: the sound is still played).
const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function playAndListen(ms = 3500) {
  let stream = null, ac = null;
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nomic');
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (_) { playOnce(3000); return null; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    ac = new AC();
    if (ac.state === 'suspended') await ac.resume();
    const an = ac.createAnalyser(); an.fftSize = 2048;
    ac.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    const level = () => { an.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]; return Math.sqrt(s / buf.length); };
    let base = 0, t0 = Date.now();
    while (Date.now() - t0 < 700) { base = Math.max(base, level()); await sleep(80); }
    startAlert();
    let peak = 0; t0 = Date.now();
    while (Date.now() - t0 < ms) { peak = Math.max(peak, level()); await sleep(80); }
    stopAlert();
    return peak > Math.max(0.03, base * 2.5);
  } catch (_) { stopAlert(); return null; }
  finally { try { stream.getTracks().forEach(t => t.stop()); } catch (_) {} try { ac && ac.close && ac.close(); } catch (_) {} }
}
