// Run with:  node --test tests/update.test.mjs       (no installs needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { compareVersions, decideUpdate, fetchUpdateConfig, pickEntry, sanitizeEntry } from '../src/updateLogic.js';

const entry = (o = {}) => ({ latestVersion: '1.1.0', minimumVersion: '1.0.0', forceUpdate: false, active: true, downloadUrl: 'https://cholvo.pages.dev/merchant-download/', releaseNotes: 'Faster.\nBug fixes.', ...o });
const both = (m = {}, r = {}) => ({ merchant: entry(m), rider: entry({ downloadUrl: 'https://cholvo.pages.dev/rider-download/', ...r }) });
const server = (body, status = 200) => async () => ({ ok: status >= 200 && status < 300, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
const get = (json, app, installed, dismissed = '') => decideUpdate(pickEntry(json, app), installed, dismissed);

test('version compare', () => {
  assert.equal(compareVersions('1.0.0', '1.1.0'), -1);
  assert.equal(compareVersions('1.10.0', '1.9.0'), 1);
  assert.equal(compareVersions('1.1', '1.1.0'), 0);
  assert.equal(compareVersions('v2.0.0', '1.9.9'), 1);
  assert.equal(compareVersions('0.5.0', '0.4.1'), 1);
  assert.equal(compareVersions('garbage', '1.0.0'), 0);
});

test('1. no update available', () => {
  assert.equal(get(both(), 'merchant', '1.1.0').mode, 'none');
  assert.equal(get(both(), 'merchant', '1.2.0').mode, 'none');
});

test('2. optional update available', () => {
  const d = get(both(), 'merchant', '1.0.0');
  assert.equal(d.mode, 'optional'); assert.equal(d.version, '1.1.0'); assert.equal(d.current, '1.0.0');
  assert.deepEqual(d.notes, ['Faster.', 'Bug fixes.']);
});

test('3. mandatory update (forceUpdate, and minimumVersion)', () => {
  assert.equal(get(both({ forceUpdate: true }), 'merchant', '1.0.5').mode, 'mandatory');
  assert.equal(get(both({ minimumVersion: '1.0.5' }), 'merchant', '1.0.0').mode, 'mandatory');
  assert.equal(get(both({ forceUpdate: true }), 'merchant', '1.1.0').mode, 'none');           // already up to date
  assert.equal(get(both({ forceUpdate: 'true' }), 'merchant', '1.0.0').mode, 'mandatory');    // "true" typed with quotes still works
});

test('4+5. Merchant sees only merchant, Rider only rider', () => {
  const j = both({ latestVersion: '2.0.0' }, { latestVersion: '3.0.0' });
  const m = get(j, 'merchant', '1.0.0'), r = get(j, 'rider', '1.0.0');
  assert.equal(m.version, '2.0.0'); assert.ok(m.url.includes('merchant-download'));
  assert.equal(r.version, '3.0.0'); assert.ok(r.url.includes('rider-download'));
  assert.equal(get({ rider: entry() }, 'merchant', '1.0.0').mode, 'none');   // merchant entry missing -> nothing, never falls back to rider
  assert.equal(get({ merchant: entry() }, 'rider', '1.0.0').mode, 'none');
  assert.equal(get(both({ active: false }), 'rider', '1.0.0').mode, 'optional'); // merchant switched off does not switch rider off
});

test('6+7. dismissed optional update stays hidden; a newer release shows again', () => {
  assert.equal(get(both(), 'merchant', '1.0.0', '1.1.0').mode, 'none');
  assert.equal(get(both({ latestVersion: '1.2.0' }), 'merchant', '1.0.0', '1.1.0').mode, 'optional');
  assert.equal(get(both({ latestVersion: '1.1.0', forceUpdate: true }), 'merchant', '1.0.0', '1.1.0').mode, 'mandatory'); // dismissal never beats a mandatory update
});

test('8. internet unavailable / server errors', async () => {
  assert.equal(await fetchUpdateConfig('https://x/app-update.json', 'merchant', { fetch: async () => { throw new TypeError('Failed to fetch'); } }), null);
  assert.equal(await fetchUpdateConfig('https://x/app-update.json', 'merchant', { fetch: server('oops', 500) }), null);
  assert.equal(await fetchUpdateConfig('https://x/app-update.json', 'merchant', { fetch: server('', 404) }), null);
  // timeout: a server that never answers is abandoned
  const hang = (_u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new Error('aborted'))));
  const t0 = Date.now(); assert.equal(await fetchUpdateConfig('https://x', 'merchant', { fetch: hang, timeoutMs: 80 }), null); assert.ok(Date.now() - t0 < 1500);
  // offline but a mandatory update was already known (cached last good config) -> still enforced
  const cached = pickEntry(both({ forceUpdate: true }), 'merchant');
  assert.equal(decideUpdate(cached, '1.0.0', '').mode, 'mandatory');
  // offline and nothing cached -> app works normally
  assert.equal(decideUpdate(null, '1.0.0', '').mode, 'none');
});

test('9. invalid configuration is ignored safely', async () => {
  const bad = ['{ not json', '', 'null', '[]', '"text"', '{}', JSON.stringify({ merchant: 'x' }), JSON.stringify({ merchant: entry({ latestVersion: 'soon' }) }),
    JSON.stringify({ merchant: entry({ latestVersion: undefined }) }), JSON.stringify({ merchant: entry({ downloadUrl: 'http://insecure.example' }) }),
    JSON.stringify({ merchant: entry({ downloadUrl: 'https://YOUR-WEBSITE.com/merchant-download/' }) }), JSON.stringify({ merchant: entry({ downloadUrl: 'javascript:alert(1)' }) }),
    JSON.stringify({ merchant: entry({ minimumVersion: 'abc' }) }), 'x'.repeat(30000)];
  for (const b of bad) assert.equal(await fetchUpdateConfig('https://x', 'merchant', { fetch: server(b) }), null, 'should reject: ' + b.slice(0, 50));
  assert.ok(await fetchUpdateConfig('https://x', 'merchant', { fetch: server('\uFEFF' + JSON.stringify(both())) }), 'BOM at file start is tolerated');
  assert.equal(sanitizeEntry(entry({ releaseNotes: 12345 })).releaseNotes.length, 0);                  // weird notes -> just no notes
  assert.equal(sanitizeEntry(entry({ releaseNotes: ['a', 5, null, '  b  '] })).releaseNotes.join('|'), 'a|b');
  assert.ok(sanitizeEntry(entry({ releaseNotes: '<script>alert(1)</script>' })).releaseNotes[0].includes('<script>')); // kept as TEXT; React shows it as plain text, never runs it
});

test('inactive configuration shows nothing (even if mandatory would apply)', () => {
  assert.equal(get(both({ active: false }), 'merchant', '1.0.0').mode, 'none');
  assert.equal(get(both({ active: false, forceUpdate: true, minimumVersion: '1.1.0' }), 'merchant', '1.0.0').mode, 'none');
  assert.equal(get(both({ active: 'false' }), 'merchant', '1.0.0').mode, 'none');
});

const SIBLINGS = ['../../Cholvo-main/app-update.json', '../../Cholvo-Merchant-App-main/package.json', '../../Cholvo-Rider-App-main/package.json'];
test('REAL website file (app-update.json): shipped app versions show nothing; older versions get the right popup', { skip: !SIBLINGS.every(f => existsSync(new URL(f, import.meta.url))) && 'needs the 3 project folders side by side' }, () => {
  const rd = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
  const j = rd(SIBLINGS[0]), mv = rd(SIBLINGS[1]).version, rv = rd(SIBLINGS[2]).version;
  assert.equal(get(j, 'merchant', mv).mode, 'none', 'Merchant ' + mv);
  assert.equal(get(j, 'rider', rv).mode, 'none', 'Rider ' + rv);
  assert.equal(get(j, 'merchant', '1.0.0').mode, 'optional');
  assert.equal(get(j, 'rider', '0.4.1').mode, 'optional');
  assert.ok(get(j, 'merchant', '1.0.0').url.includes('/merchant-download/'));
  assert.ok(get(j, 'rider', '0.4.1').url.includes('/rider-download/'));
});
