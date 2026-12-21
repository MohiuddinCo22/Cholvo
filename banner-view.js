/* Cholvo banner renderer. The SAME file is used by the admin preview and the Customer App
   (src/screens/bannerView.js), so what the admin sees is what customers see. */
(function (root) {
  function el(tag, css, parent, text) {
    var e = document.createElement(tag); e.style.cssText = css;
    if (text) e.textContent = text;
    parent.appendChild(e); return e;
  }
  function img(src, css, parent) {
    var e = el('img', 'position:absolute;object-fit:contain;filter:drop-shadow(0 8px 10px rgba(0,0,0,.3));' + css, parent);
    e.src = src; e.alt = ''; e.draggable = false; return e;
  }
  function anim(e, frames, opts) {
    var still = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (e.animate && !still) e.animate(frames, opts);
  }
  function render(box, b, play) {
    box.textContent = '';
    var W = box.clientWidth || 390, H = box.clientHeight || 232;
    var s = el('div', 'position:absolute;inset:0;overflow:hidden;background:linear-gradient(160deg,' + (b.color || '#b30000') + ',' + (b.color2 || '#f0441c') + ')', box);
    var items = (b.items || []).slice(0, 6), n = items.length, motion = b.motion || 'orbit';
    var left = b.pos === 'left', full = b.pos === 'full', side = left ? 'left' : 'right';
    var mw = Math.min(170, W * 0.42), mh = 165;
    var cx = left ? 12 + mw / 2 : W - 12 - mw / 2, cy = H - 14 - mh / 2;
    var main = null;
    if (b.main && full) {
      main = img(b.main, 'inset:0;width:100%;height:100%;object-fit:cover;filter:none', s);
      if (play) anim(main, [{ transform: 'scale(1)' }, { transform: 'scale(1.07)' }], { duration: 4500, fill: 'forwards' });
    }
    function placeMain() {
      if (!b.main || full) return;
      main = img(b.main, side + ':12px;bottom:14px;width:' + mw + 'px;height:' + mh + 'px;object-position:bottom', s);
      if (play) anim(main, [{ opacity: 0, transform: 'translateX(' + (left ? -40 : 40) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 600, easing: 'ease-out' });
    }
    if (motion === 'orbit') {
      /* half of the circle passes behind the main picture and half in front */
      placeMain(); if (main) main.style.zIndex = 2;
      var rx = mw / 2 - 6, ry = 62, size = 46;
      items.forEach(function (src, i) {
        var frames = [], a0 = i / n * Math.PI * 2;
        for (var k = 0; k <= 24; k++) {
          var a = a0 + k / 24 * Math.PI * 2, front = Math.sin(a) > 0;
          frames.push({ transform: 'translate(' + (Math.cos(a) * rx) + 'px,' + (Math.sin(a) * ry) + 'px) scale(' + (0.9 + 0.2 * Math.sin(a)) + ')', zIndex: front ? 3 : 1 });
        }
        var e = img(src, 'left:' + (cx - size / 2) + 'px;top:' + (cy - size / 2) + 'px;width:' + size + 'px;height:' + size + 'px;z-index:' + frames[0].zIndex, s);
        e.style.transform = frames[0].transform;
        if (play) anim(e, frames, { duration: 9000, iterations: Infinity });
      });
    } else if (motion === 'slide') {
      var step = 92, span = Math.max(step * n, W * 0.75), from = left ? -80 : W + 10;
      items.forEach(function (src, i) {
        var at = W * 0.42 + i * step;
        var e = img(src, 'left:0;bottom:30px;width:80px;height:80px;transform:translateX(' + at + 'px)', s);
        if (play) anim(e, [{ transform: 'translateX(' + from + 'px)' }, { transform: 'translateX(' + (from + (left ? span : -span)) + 'px)' }], { duration: span * 22, iterations: Infinity, delay: -(i / n) * span * 22 });
      });
      placeMain();
    } else if (motion === 'showcase') {
      placeMain();
      var z = b.main && !full ? 92 : 140, each = 1800;
      var pos = b.main && !full ? (left ? 'left:' + (mw - 6) + 'px' : 'right:' + (mw - 6) + 'px') : side + ':20px';
      items.forEach(function (src, i) {
        var e = img(src, pos + ';bottom:30px;width:' + z + 'px;height:' + z + 'px;opacity:' + (i ? 0 : 1), s);
        if (play && n > 1) {
          var p = 1 / n;
          anim(e, [{ opacity: 0, transform: 'translateY(40px) scale(.6) rotate(-25deg)', offset: 0 }, { opacity: 1, transform: 'none', offset: p * 0.25 },
            { opacity: 1, transform: 'none', offset: p * 0.8 }, { opacity: 0, transform: 'translateY(-40px) scale(.6) rotate(25deg)', offset: p },
            { opacity: 0, transform: 'none', offset: 1 }], { duration: each * n, iterations: Infinity, delay: each * i, fill: 'backwards' });
        }
      });
    } else {
      placeMain();
      var spots = [[0.47, 0.36], [0.90, 0.33], [0.50, 0.80], [0.92, 0.70], [0.36, 0.30], [0.70, 0.30]];
      items.forEach(function (src, i) {
        var x = left ? 1 - spots[i][0] : spots[i][0];
        var e = img(src, 'left:' + (x * W - 24) + 'px;top:' + (spots[i][1] * H - 24) + 'px;width:48px;height:48px;z-index:2', s);
        if (play) anim(e, [{ transform: 'translateY(0) rotate(-6deg)' }, { transform: 'translateY(-10px) rotate(6deg)' }], { duration: 1500 + i * 180, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
      });
    }
    if (b.title || b.tag || b.button) {
      var t = el('div', 'position:absolute;z-index:4;bottom:30px;' + (left ? 'right:20px;align-items:flex-end;text-align:right;' : 'left:20px;align-items:flex-start;text-align:left;') + 'max-width:52%;display:flex;flex-direction:column;gap:6px;color:#fff', s);
      var parts = [];
      if (b.tag) parts.push(el('span', 'background:#ffd43b;color:#222;font-weight:800;font-size:11px;padding:2px 8px;border-radius:6px', t, b.tag));
      if (b.title) parts.push(el('span', 'font-size:26px;line-height:1.15;font-weight:800;text-shadow:0 3px 8px rgba(0,0,0,.4)', t, b.title));
      if (b.button) parts.push(el('span', 'font-size:12px;font-weight:700;background:rgba(0,0,0,.5);padding:5px 12px;border-radius:14px', t, b.button + ' ›'));
      if (play) parts.forEach(function (p, i) { anim(p, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: i * 120, fill: 'backwards' }); });
    }
  }
  root.CholvoBanner = { render: render };
})(window);
