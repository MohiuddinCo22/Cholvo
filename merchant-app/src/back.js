import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';

// Android phone Back button: the top-most open layer (sheet, menu page, booking step, tab...) handles it.
// Only when nothing is open (Home / Login) does Back leave the app, and then only on a second press within 2 seconds.
const stack = [];

export function useBack(active, fn) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return undefined;
    const h = () => ref.current();
    stack.push(h);
    return () => { const i = stack.lastIndexOf(h); if (i > -1) stack.splice(i, 1); };
  }, [active]);
}

function toast(msg) {
  const el = document.createElement('div');
  el.textContent = msg;
  el.style.cssText = 'position:fixed;left:50%;bottom:calc(96px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:99999;max-width:86vw;padding:10px 18px;border-radius:99px;background:rgba(11,25,44,.92);color:#fff;font:600 13px/1.4 sans-serif;text-align:center;pointer-events:none';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1800);
}

export function initBack() {
  if (!Capacitor.isNativePlatform()) return;
  let last = 0;
  CapApp.addListener('backButton', () => {
    const top = stack[stack.length - 1];
    if (top) { top(); return; }
    const now = Date.now();
    if (now - last < 2000) { CapApp.exitApp(); return; }
    last = now;
    toast('আবার Back চাপলে অ্যাপ বন্ধ হবে');
  });
}
