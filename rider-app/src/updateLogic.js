// Cholvo update check - PURE logic (no React, no browser APIs). The same file is used by the Merchant and the Rider app.
// The app reads ONE entry ("merchant" or "rider") of app-update.json on the Cholvo website and decides what to show.

const MAX_NOTE_LINES = 8;
const MAX_NOTE_LEN = 200;

// "1.2.3" / "v1.2" -> [1,2,3] ; anything else -> null
export function parseVersion(v) {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v).trim().replace(/^v/i, '');
  if (!/^\d{1,5}(\.\d{1,5}){0,3}$/.test(s)) return null;
  return s.split('.').map(n => parseInt(n, 10));
}

// -1 (a older than b), 0 (same / cannot compare), 1 (a newer than b)
export function compareVersions(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return 0;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

const cleanVersion = v => { const p = parseVersion(v); return p ? p.join('.') : null; };

// true / "true" / "yes" / "on" / 1  -> true ; false / "false" / "no" / "off" / 0 -> false ; anything else -> fallback
function toBool(v, fallback) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v === 1 ? true : v === 0 ? false : fallback;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (['true', 'yes', 'on', '1'].includes(s)) return true;
    if (['false', 'no', 'off', '0'].includes(s)) return false;
  }
  return fallback;
}

// A usable download page address: https, no spaces, and not the "YOUR-WEBSITE" placeholder.
export function validUrl(u) {
  if (typeof u !== 'string') return false;
  const s = u.trim();
  return s.length <= 500 && /^https:\/\/[^\s/$.?#][^\s]*$/i.test(s) && !/YOUR-WEBSITE/i.test(s);
}

// releaseNotes may be a text (new lines allowed) or a list of texts -> list of short plain strings
export function cleanNotes(v) {
  const lines = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\r?\n/) : [];
  return lines
    .filter(x => typeof x === 'string')
    .map(x => x.trim().slice(0, MAX_NOTE_LEN))
    .filter(Boolean)
    .slice(0, MAX_NOTE_LINES);
}

// One entry of the JSON -> clean config, or null if it cannot be trusted.
export function sanitizeEntry(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  const latestVersion = cleanVersion(e.latestVersion);
  if (!latestVersion) return null;
  const minimumVersion = e.minimumVersion === undefined || e.minimumVersion === '' ? '0' : cleanVersion(e.minimumVersion);
  if (!minimumVersion) return null;
  if (!validUrl(e.downloadUrl)) return null;
  return {
    latestVersion,
    minimumVersion,
    forceUpdate: toBool(e.forceUpdate, false),
    active: toBool(e.active, true),
    downloadUrl: e.downloadUrl.trim(),
    releaseNotes: cleanNotes(e.releaseNotes),
  };
}

// The app only ever looks at its OWN key. Never the other app's.
export function pickEntry(json, appKey) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  return sanitizeEntry(json[appKey]);
}

// What should the person see?  -> { mode: 'none' | 'optional' | 'mandatory', version, current, url, notes }
//   inactive config                      -> none
//   installed >= latest and >= minimum   -> none
//   installed < minimum                  -> mandatory
//   installed < latest and forceUpdate   -> mandatory
//   installed < latest (optional)        -> optional, unless this exact version was already dismissed with "Later"
export function decideUpdate(cfg, installed, dismissed) {
  const none = { mode: 'none' };
  if (!cfg || !cfg.active || !parseVersion(installed)) return none;
  const behindLatest = compareVersions(installed, cfg.latestVersion) < 0;
  const belowMinimum = compareVersions(installed, cfg.minimumVersion) < 0;
  if (!behindLatest && !belowMinimum) return none;
  const mandatory = belowMinimum || (cfg.forceUpdate && behindLatest);
  if (!mandatory && dismissed && compareVersions(dismissed, cfg.latestVersion) === 0) return none;
  const version = behindLatest ? cfg.latestVersion : cfg.minimumVersion;
  return { mode: mandatory ? 'mandatory' : 'optional', version, current: String(installed), url: cfg.downloadUrl, notes: cfg.releaseNotes };
}

// Download + validate. NEVER throws: any problem (offline, timeout, server error, bad JSON, missing entry) -> null.
export async function fetchUpdateConfig(url, appKey, opts = {}) {
  const doFetch = opts.fetch || (typeof fetch === 'function' ? fetch : null);
  if (!doFetch) return null;
  const timeoutMs = opts.timeoutMs || 8000;
  let timer = null;
  try {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    if (ctl) timer = setTimeout(() => ctl.abort(), timeoutMs);
    const res = await doFetch(url, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: ctl ? ctl.signal : undefined });
    if (!res || !res.ok) return null;
    const text = await res.text();
    if (text.length > 20000) return null;
    return pickEntry(JSON.parse(text.replace(/^\uFEFF/, '')), appKey);
  } catch (_) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
