/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { scoreFor, scoreTone } from '../src/book/bookView';
import { createBackup, backupToText, parseBackup } from '../src/lib/backup';
import { deleteGroup, emptySide, mergeBySide } from '../src/lib/groups';
import { ROOT_ID, Repertoire, addMove } from '../src/lib/repertoire';
import { recordDrillAnswer } from '../src/lib/srs';
import { recordTrained, trainRows, trainedLabel, trainingSummary } from '../src/lib/stats';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 23, 12).getTime();

/** White lines, with the id of each line's moves. */
function build(...lines: string[]): { rep: Repertoire; ids: string[][] } {
  let rep = emptySide('w', 0);
  const ids = lines.map((l) => {
    const chess = new Chess();
    let id = ROOT_ID;
    return l.split(' ').map((san) => {
      const m = chess.move(san);
      const res = addMove(rep, id, { from: m.from, to: m.to }, 0)!;
      rep = res.rep;
      return (id = res.nodeId);
    });
  });
  return { rep, ids };
}
const rows = (rep: Repertoire) => trainRows([rep], NOW).map((r) => [r.opening.group.name, r.lastTrained]);

test('openings are listed longest untrained first, never trained at the top', () => {
  const { rep, ids } = build('e4 c6 d4', 'e4 e6 d4', 'e4 c5 Nf3');
  const trained = recordTrained(recordTrained(rep, ids[0][2], NOW - DAY), ids[1][2], NOW - 5 * DAY);
  assert.deepEqual(rows(trained), [['Sicilian Defense', null], ['French Defense', NOW - 5 * DAY], ['Caro-Kann Defense', NOW - DAY]]);
});

test('a shared first move does not make other openings look trained', () => {
  const { rep, ids } = build('e4 c6 d4', 'e4 e6 d4');
  assert.deepEqual(rows(recordDrillAnswer(rep, ids[0][0], true, NOW)).map((r) => r[1]), [null, null]);
  // A move only one opening has does count, which covers training from before dates were kept.
  assert.deepEqual(rows(recordDrillAnswer(rep, ids[0][2], true, NOW)), [['French Defense', null], ['Caro-Kann Defense', NOW]]);
});

test('lines due in each opening add up to the total', () => {
  const { rep, ids } = build('e4 c6 d4', 'e4 c6 Nc3', 'e4 e6 d4');
  const due = (r: Repertoire) => trainRows([r], NOW).map((x) => [x.opening.group.name, x.due]).sort();
  assert.deepEqual(due(rep), [['Caro-Kann Defense', 2], ['French Defense', 1]]);
  assert.equal(trainingSummary([rep], NOW).due, 3);
  const one = [ids[0][0], ids[0][2], ids[2][2]].reduce((r, id) => recordDrillAnswer(r, id, true, NOW), rep);
  assert.deepEqual(due(one), [['Caro-Kann Defense', 1], ['French Defense', 0]]);
  assert.equal(trainingSummary([one], NOW).due, 1);
});

test('the date survives the line getting longer, and goes with a deleted opening', () => {
  const { rep, ids } = build('e4 c6 d4', 'e4 e6 d4');
  const done = recordTrained(rep, ids[0][2], NOW);
  const longer = addMove(done, ids[0][2], { from: 'd7', to: 'd5' }, 0)!.rep;
  assert.deepEqual(rows(longer).at(-1), ['Caro-Kann Defense', NOW]);
  assert.deepEqual(deleteGroup(longer, 'Caro-Kann Defense').trained, {});
});

test('backups keep the dates, and older backups without them still restore', () => {
  const { rep, ids } = build('e4 c6 d4');
  const done = recordTrained(rep, ids[0][2], NOW);
  assert.deepEqual(parseBackup(backupToText(createBackup([done], '1'))).repertoires[0].trained, { [ids[0][2]]: NOW });
  assert.equal(parseBackup(backupToText(createBackup([rep], '1'))).repertoires[0].trained, undefined);
  const merged = mergeBySide([rep, { ...done, id: 'restored', createdAt: 1 }])[0];
  assert.deepEqual(Object.values(merged.trained!), [NOW]);
});

test('last trained reads by calendar day', () => {
  assert.equal(trainedLabel(null, NOW), 'Never');
  assert.equal(trainedLabel(NOW - 60_000, NOW), 'Today');
  assert.equal(trainedLabel(NOW - 13 * 3_600_000, NOW), 'Yesterday');
  assert.equal(trainedLabel(NOW - 4 * DAY, NOW), '4 days ago');
});

test('a move\'s score is from your side', () => {
  const row = { white: 0.5, draws: 0.06, black: 0.44 };
  assert.ok(Math.abs(scoreFor(row, 'w') - 0.53) < 1e-9 && Math.abs(scoreFor(row, 'b') - 0.47) < 1e-9);
  assert.equal(scoreTone(0.53, 1000), 'good');
  assert.equal(scoreTone(0.5, 1000), 'even');
  assert.equal(scoreTone(0.47, 1000), 'bad');
  assert.equal(scoreTone(0.9, 10), 'even');
});
