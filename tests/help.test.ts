/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { HELP, helpFor } from '../src/lib/help';

const app = join(__dirname, '../src/app');
const files = (readdirSync(app, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx') && !f.endsWith('_layout.tsx'));

test('every page has an explainer', () => {
  assert.ok(files.length >= 19);
  for (const f of files) {
    const page = f.replace('(tabs)/', '').replace(/\.tsx$/, '');
    assert.ok(helpFor(page), `${relative('.', f)} has no entry in src/lib/help.ts`);
  }
});

test('every tab offers its own, as tabs have no header to put it in', () => {
  for (const f of files.filter((x) => x.startsWith('(tabs)/'))) {
    const page = f.replace('(tabs)/', '').replace('.tsx', '');
    assert.ok(readFileSync(join(app, f), 'utf8').includes(`help="${page}"`), f);
  }
});

test('explainers are short', () => {
  for (const [page, { points }] of Object.entries(HELP)) {
    assert.ok(points.length >= 1 && points.length <= 5, page);
    for (const p of points) assert.ok(p.length <= 160, `${page}: ${p}`);
  }
});
