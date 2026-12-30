/// <reference types="node" />
process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { backupToText, createBackup, parseBackup } from '../src/lib/backup';
import { emptySide } from '../src/lib/groups';
import { makeTasks, remaining, taskLines, taskTitle } from '../src/lib/plan';
import { ROOT_ID, Repertoire, addMove } from '../src/lib/repertoire';
import { recordTrained } from '../src/lib/stats';
import { cleanTournament, countdown, daysUntil, endOf, monthGrid, phaseOf } from '../src/lib/tournament';

test('counts the days, across months, years and clock changes', () => {
  assert.equal(daysUntil('2027-01-19', '2026-12-30'), 20);
  assert.equal(daysUntil('2026-03-30', '2026-03-28'), 2);
  assert.equal(daysUntil('2026-10-26', '2026-10-24'), 2);
  assert.deepEqual(['2026-12-30', '2026-12-31', '2027-01-19', '2026-12-29'].map((d) => countdown(d, '2026-12-30')), ['Today', 'Tomorrow', '20 days to go', 'Finished']);
});

test('the weeks before build, then sharpen, and the last days refresh', () => {
  const on = (day: string) => phaseOf({ name: 'x', day }, '2026-12-30');
  assert.deepEqual(['2027-01-14', '2027-01-13', '2027-01-03', '2027-01-02', '2026-12-30', '2026-12-29'].map(on), ['build', 'sharpen', 'sharpen', 'refresh', 'refresh', null]);
  assert.equal(phaseOf(null, '2026-12-30'), null);
});

test('a month starts its weeks on Monday', () => {
  const jan = monthGrid(2027, 0);
  assert.deepEqual(jan[0], [null, null, null, null, '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.equal(jan[jan.length - 1][6], '2027-01-31');
  assert.ok(monthGrid(2026, 1).every((w) => w.length === 7));
});

test('backups keep the tournament, and nonsense is left out', () => {
  const t = { name: 'Club', day: '2027-01-19' };
  assert.deepEqual(parseBackup(backupToText(createBackup([emptySide('w')], '1', 1, {}, {}, undefined, t))).tournament, t);
  assert.equal(parseBackup(backupToText(createBackup([emptySide('w')], '1'))).tournament, null);
  assert.equal(cleanTournament({ name: 'x', day: '2027-02-31' }), null);
  assert.equal(cleanTournament({ day: '2027-02-01' }), null);
});

const NOW = new Date('2026-12-30T12:00:00').getTime();
const DAY = 86_400_000;
function build(...lines: string[]): Repertoire {
  let rep = emptySide('w');
  for (const l of lines) {
    const chess = new Chess();
    let id = ROOT_ID;
    for (const san of l.split(' ')) {
      const m = chess.move(san);
      const res = addMove(rep, id, { from: m.from, to: m.to }, NOW)!;
      rep = res.rep;
      id = res.nodeId;
    }
  }
  return rep;
}
/** Every move learned; those of lines with a given move fall due on another day. */
const learned = (rep: Repertoire, days: number, late: Record<string, number> = {}): Repertoire => ({
  ...rep,
  cards: Object.fromEntries(Object.entries(rep.cards).map(([id, c]) => [id, { ...c, interval: 5, reps: 3, due: NOW + (late[rep.nodes[id].san] ?? days) * DAY }])),
});
const base = build('e4 e5 Nf3 Nc6 Bc4', 'e4 c5 Nf3 d6 d4', 'e4 e6 d4 d5 Nc3');
const gap = { side: 'w' as const, nodeId: ROOT_ID, title: 'x', uci: 'c7c6' };
const kinds = (rep: Repertoire, phase: 'build' | 'sharpen' | 'refresh' | null, minutes = 15) =>
  makeTasks([rep], { minutes, gap, now: NOW, phase, by: endOf('2027-01-01') }).map((t) => t.kind);

test('the plan learns first, then sharpens, and adds nothing new in the last days', () => {
  assert.deepEqual(kinds(base, 'build'), ['gap', 'due']);
  assert.deepEqual(kinds(base, 'sharpen'), ['due', 'gap']);
  assert.deepEqual(kinds(base, 'refresh'), ['due']);
  assert.deepEqual(kinds(base, null), ['due', 'gap']);
  assert.deepEqual(kinds(base, 'build', 5), ['gap', 'due']);
});

test('in the last days, lines that would fall due by the tournament are brought forward', () => {
  const rep = learned(base, 30, { Bc4: 1, Nc3: 2 });
  const [task, ...rest] = makeTasks([rep], { minutes: 15, gap, now: NOW, phase: 'refresh', by: endOf('2027-01-01') });
  assert.deepEqual([task.kind, ...rest.map((t) => t.kind)], ['refresh', 'opening'], 'time to spare goes to other lines they know');
  assert.equal(taskTitle(task), 'Refresh 2 lines before your tournament');
  assert.equal(taskLines(task, [rep], NOW).length, 2, 'they are not due yet, but still to do');
  const after = recordTrained(rep, task.targets[0].id, NOW + 1000);
  assert.equal(remaining(task, [after], NOW + 1000).length, 1);
  assert.deepEqual(kinds(learned(base, 30), 'refresh'), ['opening'], 'everything is fresh already');
});
