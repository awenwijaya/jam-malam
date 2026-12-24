import test from 'node:test';
import assert from 'node:assert/strict';
import { VENUES, DEFAULT_VENUE } from '../public/js/shared/venues.js';
import { VENUE_ART } from '../public/js/venues.js';

test('tiap lokasi yang bisa dipilih punya gambar, dan sebaliknya', () => {
  assert.deepEqual(Object.keys(VENUE_ART), Object.keys(VENUES));
  assert.ok(VENUES[DEFAULT_VENUE]);
});
