// New-order alert: vibration + a short double beep (the beep is skipped silently if the phone blocks audio until the first tap).
let ctx;
export function ding() {
  try { if (navigator.vibrate) navigator.vibrate([200, 120, 200, 120, 300]); } catch (_) {}
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = ctx || new AC();
    if (ctx.state === 'suspended') ctx.resume();
    [0, 0.28].forEach(d => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = d ? 988 : 784;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + d); g.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + d + 0.24);
      o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.26);
    });
  } catch (_) {}
}
