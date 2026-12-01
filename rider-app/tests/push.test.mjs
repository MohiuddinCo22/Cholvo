import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const push = await readFile(new URL('../src/push.js', import.meta.url), 'utf8');

test('Rider push channel creation is Android-only so iOS registration is not aborted', () => {
  assert.match(push, /Capacitor\.getPlatform\(\) === 'android'/);
  assert.match(push, /PushNotifications\.addListener\('registration'/);
  assert.match(push, /PushNotifications\.addListener\('registrationError'/);
});
