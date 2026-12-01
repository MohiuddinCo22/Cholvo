import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = rel => fs.readFileSync(path.resolve(here, rel), 'utf8');

test('rider diagnostics stays on authenticated server APIs (no direct Firestore SDK)', () => {
  const source = read('../src/diagnostics.jsx');
  assert.doesNotMatch(source, /from\s+['"]firebase\/firestore['"]/);
  assert.doesNotMatch(source, /\b(?:setDoc|updateDoc|addDoc|deleteDoc|writeBatch)\s*\(/);
  assert.match(source, /updateLocation\s*\(/);
  assert.match(source, /\/api\/health/);
});

test('rider push token lifecycle uses the authenticated API helper', () => {
  const source = read('../src/push.js');
  assert.match(source, /from\s+['"]\.\/riderApi\.js['"]/);
  assert.match(source, /updatePushToken\s*\(/);
  assert.doesNotMatch(source, /from\s+['"]firebase\/firestore['"]/);
  assert.doesNotMatch(source, /\b(?:setDoc|updateDoc|addDoc|deleteDoc|writeBatch)\s*\(/);
});
