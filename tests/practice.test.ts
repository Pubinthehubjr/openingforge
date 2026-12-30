/// <reference types="node" />
// Clocks change in this time zone, which must not break a streak.
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backupToText, createBackup, parseBackup } from '../src/lib/backup';
import { emptySide } from '../src/lib/groups';
import { Practice, countLine, dayKey, mergePractice, practiceFrom, streak, weekOf } from '../src/lib/practice';

const at = (s: string) => new Date(`${s}T21:30:00`);

test('a streak counts days in a row, and lasts through today until midnight', () => {
  let p: Practice = {};
  assert.equal(streak(p, at('2026-12-28')), 0);
  for (const d of ['2026-12-25', '2026-12-26', '2026-12-27']) p = countLine(p, at(d));
  assert.equal(streak(p, at('2026-12-27')), 3);
  assert.equal(streak(p, at('2026-12-28')), 3);
  assert.equal(streak(p, at('2026-12-29')), 0);
  p = countLine(countLine(p, at('2026-12-28')), at('2026-12-28'));
  assert.equal(p['2026-12-28'], 2);
  assert.equal(streak(p, at('2026-12-28')), 4);
});

test('streaks run across the clock changes, months and years, late at night too', () => {
  for (const [from, days] of [['2026-03-20', 20], ['2026-10-15', 20], ['2026-12-20', 20]] as const) {
    let p: Practice = {};
    const d = new Date(`${from}T00:10:00`);
    for (let i = 0; i < days; i++) p = countLine(p, new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, i % 2 ? 23 : 0, 50));
    assert.equal(Object.keys(p).length, days);
    assert.equal(streak(p, new Date(d.getFullYear(), d.getMonth(), d.getDate() + days - 1, 23, 59)), days);
  }
});

test('a week runs from Monday to Sunday and compares with the one before', () => {
  // 28 December 2026 is a Monday.
  const p = { '2026-12-20': 9, '2026-12-21': 2, '2026-12-27': 3, '2026-12-28': 4, '2026-12-30': 1 };
  const w = weekOf(p, at('2026-12-30'));
  assert.deepEqual(w.days.map((d) => d.key)[0], '2026-12-28');
  assert.deepEqual(w.days.map((d) => d.key)[6], '2027-01-03');
  assert.deepEqual(w.days.map((d) => d.when), ['past', 'past', 'today', 'future', 'future', 'future', 'future']);
  assert.equal(w.lines, 5);
  assert.equal(w.before, 5);
  assert.equal(weekOf(p, at('2026-12-27')).lines, 5);
});

test('practice is kept in backups, and worked out for older ones', () => {
  const day = at('2026-12-24').getTime();
  const rep = { ...emptySide('w', 0), trained: { root: day } };
  assert.deepEqual(practiceFrom([rep]), { '2026-12-24': 1 });
  const p = { '2026-12-26': 3 };
  assert.deepEqual(parseBackup(backupToText(createBackup([rep], '1', 0, { practice: p }))).practice, p);
  assert.deepEqual(parseBackup(backupToText(createBackup([rep], '1', 0))).practice, { [dayKey(new Date(day))]: 1 });
  const odd = JSON.stringify({ ...createBackup([rep], '1', 0), practice: { '2026-12-26': 2, x: 1, '2026-12-27': 'a' } });
  assert.deepEqual(parseBackup(odd).practice, { '2026-12-26': 2 });
  assert.deepEqual(mergePractice({ a: 1, b: 5 }, { b: 2, c: 3 }), { a: 1, b: 5, c: 3 });
});
