import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../website/admin.html', import.meta.url), 'utf8');

test('Admin navigation exposes the Pickup GPS editor view', () => {
  assert.match(html, /data-t="pickup"/);
  assert.match(html, /id="pickupV"/);
  assert.match(html, /pickup:\['#pickupV',\(\)=>initPickupEditor\(\),'Pickup GPS'\]/);
});

test('Pickup editor provides target, coordinates, service area and map selection', () => {
  for (const id of ['pickupTargetType', 'pickupTargetId', 'pickupLat', 'pickupLng', 'pickupArea', 'pickupMap', 'pickupSave']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /pickupMap\.on\('click'/);
  assert.match(html, /draggable:true/);
});

test('Pickup editor saves only through the server-authoritative Admin API', () => {
  assert.match(html, /CholvoAdminApi\.updatePickupLocation\(targetType,targetId/);
  assert.doesNotMatch(html, /db\.(?:collection|doc)\([^\n]*pickupLocation[^\n]*\)\.(?:set|update)/);
  assert.match(html, /confirm\('এই রেকর্ডের Pickup GPS পরিবর্তন করবেন\?'/);
});
