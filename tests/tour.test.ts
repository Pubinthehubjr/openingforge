/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TOUR } from '../src/lib/tour';

const read = (f: string) => readFileSync(join(__dirname, '../src', f), 'utf8');

test('the tour covers every tab, in order and by the name it has', () => {
  const tabs = [...read('app/(tabs)/_layout.tsx').matchAll(/name="(\w+)"\s+options=\{\{\s*title: '(\w+)'/g)].map((m) => [m[1], m[2]]);
  assert.equal(tabs.length, 5);
  assert.deepEqual(TOUR.map((p) => [p.tab, p.name]), tabs);
});

test('its points are short, and it can be opened from every explainer', () => {
  for (const p of TOUR) for (const point of p.points) assert.ok(point.length <= 85, point);
  assert.ok(read('components/ui.tsx').includes('openTour()'));
});
