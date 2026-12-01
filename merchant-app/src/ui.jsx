import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBack } from './back.js';

const P = {
  wallet: <><path d="M3 7a2 2 0 0 1 2-2h13v4" /><path d="M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z" /><circle cx="16.5" cy="14.5" r="1" /></>,
  headset: <><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3" y="13" width="4" height="6" rx="1.5" /><rect x="17" y="13" width="4" height="6" rx="1.5" /><path d="M19 19c0 1.5-2 2-4 2" /></>,
  dots: <path d="M5 12h.01M12 12h.01M19 12h.01" />,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
  keyboard: <><rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" /></>,
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  box: <><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="m3 8 9 5 9-5M12 13v8" /></>,
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
  plus: <path d="M12 5v14M5 12h14" />,
  locate: <><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="8" /><path d="M12 1v3M12 20v3M1 12h3M20 12h3" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></>,
  bell: <><path d="M6 9a6 6 0 0 1 12 0c0 6 2 8 2 8H4s2-2 2-8z" /><path d="M10 21a2 2 0 0 0 4 0" /></>,
  store: <><path d="M3 9 4.5 4h15L21 9z" /><path d="M5 9v11h14V9" /><path d="M10 20v-5h4v5" /></>,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  check: <path d="m5 12 5 5 9-10" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  next: <path d="M5 12h14M13 6l6 6-6 6" />,
  eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <><path d="M3 3l18 18" /><path d="M10.6 6.1A9.7 9.7 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3 3.8M6.5 6.7C3.7 8.4 2 12 2 12s4 7 10 7a9.6 9.6 0 0 0 4-.9" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>,
  down: <path d="m6 9 6 6 6-6" />,
  right: <path d="m9 6 6 6-6 6" />,
  pin: <><path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z" /><circle cx="12" cy="9" r="2.5" /></>,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  logout: <path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9" />,
  bike: <><circle cx="6" cy="17" r="3" /><circle cx="18" cy="17" r="3" /><path d="M6 17l4-8h5l3 8M10 9 8 6H6M13 13h5" /></>,
  hourglass: <path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" />,
  shield: <><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" /><path d="m9 12 2 2 4-4" /></>,
  calendar: <><rect x="4" y="5" width="16" height="16" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
  alert: <><path d="M12 3 2 20h20z" /><path d="M12 10v5M12 18h.01" /></>,
  doc: <><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 13h7M9 17h7" /></>,
  user2: <><circle cx="12" cy="9" r="3.5" /><path d="M5 20c1-4 4-5 7-5s6 1 7 5" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 8h.01M11 12h1v5h1" /></>,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="m4 18 5-5 4 4 3-3 4 4" /></>,
  utensils: <><path d="M6 3v7a2 2 0 0 0 4 0V3M8 12v9M17 3c-2 1.5-3 4-3 7 0 2 1 3 3 3v8" /></>,
  grid: <><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>,
  tag: <><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1" /></>,
};

export function Icon({ n, size = 20, className = '', sw = 1.9 }) {
  return <svg className={'ic ' + className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[n]}</svg>;
}

// ---------- status helpers ----------
export function statusClass(s = '') {
  const x = String(s).toLowerCase();
  if (x.includes('cancel')) return 'cancelled';
  if (x.includes('deliver') && !x.includes('return')) return 'delivered';
  if (x.includes('return')) return 'returned';
  if (x.includes('way') || x.includes('picked') || x.includes('drop')) return 'progress';
  return 'pending';
}
// what the home screen counts as "In Progress" = anything not delivered / returned / cancelled
export function category(o) {
  const c = statusClass(o.status);
  return c === 'delivered' || c === 'returned' || c === 'cancelled' ? c : 'active';
}
export function stepOf(s = '') {
  const x = String(s).toLowerCase();
  if (x.includes('deliver') && !x.includes('return')) return 3;
  if (x.includes('way') || x.includes('drop')) return 2;
  if (x.includes('picked')) return 1;
  return 0;
}

export function StatusChip({ status }) {
  const c = statusClass(status);
  return <span className={'chip ' + c}><i />{status || 'Pending'}</span>;
}

// ---------- small building blocks ----------
export function CountUp({ value }) {
  const [n, setN] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof value !== 'number') { setN(value); from.current = value; return undefined; }
    const start = from.current, t0 = performance.now(), dur = 700;
    let raf;
    const tick = t => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      setN(Math.round(start + (value - start) * e));
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{typeof value === 'number' ? n : '—'}</>;
}

export function Skeleton({ h = 96, r = 22, w = '100%' }) {
  return <div className="skel" style={{ height: h, borderRadius: r, width: w }} />;
}

export function Sheet({ open, onClose, children }) {
  useBack(open, onClose);
  if (!open) return null;
  return createPortal(<div className="sheetOverlay" onClick={onClose}><div className="sheet" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}><i className="sheetGrip" />{children}</div></div>, document.body);
}

export function Empty({ icon = 'box', title, text, action }) {
  return <div className="empty"><span className="emptyArt"><Icon n={icon} size={34} /></span><b>{title}</b>{text && <small>{text}</small>}{action}</div>;
}

export function Field({ label, icon, children, hint, optional }) {
  return <label className="fld"><span className="fldLabel">{label}{optional && <em>ঐচ্ছিক</em>}</span><span className="fldBox">{icon && <Icon n={icon} size={18} />}{children}</span>{hint && <small className="fldHint">{hint}</small>}</label>;
}

export function Spinner() { return <span className="spin" aria-hidden="true" />; }

export function AuthShell({ children, onBack, title, sub, wide }) {
  return <main className="authScreen">
    <div className="authHero">
      <div className="authHeroTop">
        {onBack ? <button type="button" className="roundBtn ghost" onClick={onBack} aria-label="Back"><Icon n="back" /></button> : <span />}
        <span className="authBadge">Merchant Portal</span>
      </div>
      <img className="authLogo" src="/cholvo-logo.jpg" alt="Cholvo" />
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
    </div>
    <div className={'authCard' + (wide ? ' wide' : '')}>{children}</div>
    <small className="authFoot">Everything Moves With Cholvo.</small>
  </main>;
}
