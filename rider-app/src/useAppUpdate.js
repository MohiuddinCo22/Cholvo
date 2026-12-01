// React hook: keeps the update state for ONE app. Identical in the Merchant and the Rider app.
//  - checks shortly after launch (never blocks start-up) and when the app comes back to the front
//  - at most one network call per 5 minutes (a failed call is retried after 1 minute)
//  - remembers the last good answer, so an already-known mandatory update still applies when the phone is offline
//  - remembers "Later" for that exact version only; a newer version shows again
import { useCallback, useEffect, useRef, useState } from 'react';
import { compareVersions, decideUpdate, fetchUpdateConfig, pickEntry } from './updateLogic.js';

const MIN_GAP_MS = 5 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const START_DELAY_MS = 800;

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* storage full / blocked: the app still works */ } },
};

function readCache(appKey) {
  try { return pickEntry({ [appKey]: JSON.parse(store.get('cholvoUpd.cfg.' + appKey) || 'null') }, appKey); } catch (_) { return null; }
}

export function useAppUpdate({ appKey, url, installed }) {
  const [cfg, setCfg] = useState(() => readCache(appKey));
  const [dismissed, setDismissed] = useState(() => store.get('cholvoUpd.dismissed.' + appKey) || '');
  const lastAt = useRef(0);
  const busy = useRef(false);
  const alive = useRef(true);

  const check = useCallback(async (force) => {
    if (busy.current) return;
    if (!force && Date.now() - lastAt.current < MIN_GAP_MS) return;
    busy.current = true;
    try {
      const fresh = await fetchUpdateConfig(url, appKey);
      if (fresh) {
        lastAt.current = Date.now();
        store.set('cholvoUpd.cfg.' + appKey, JSON.stringify(fresh));
        if (alive.current) setCfg(fresh);
      } else {
        lastAt.current = Date.now() - MIN_GAP_MS + RETRY_MS; // offline / bad answer: keep the old data, try again in ~1 minute
      }
    } finally { busy.current = false; }
  }, [url, appKey]);

  useEffect(() => {
    alive.current = true;
    const t = setTimeout(() => check(true), START_DELAY_MS);
    const again = () => { if (document.visibilityState !== 'hidden') check(false); };
    document.addEventListener('visibilitychange', again);
    window.addEventListener('focus', again);
    return () => { alive.current = false; clearTimeout(t); document.removeEventListener('visibilitychange', again); window.removeEventListener('focus', again); };
  }, [check]);

  const info = decideUpdate(cfg, installed, dismissed);

  const dismiss = useCallback(() => {
    if (!cfg || compareVersions(installed, cfg.latestVersion) >= 0) return;
    if (decideUpdate(cfg, installed, '').mode !== 'optional') return; // a mandatory update can never be dismissed
    store.set('cholvoUpd.dismissed.' + appKey, cfg.latestVersion);
    setDismissed(cfg.latestVersion);
  }, [cfg, installed, appKey]);

  return { info, dismiss, recheck: () => check(false) };
}
