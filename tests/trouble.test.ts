/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { backupToText, createBackup, parseBackup } from '../src/lib/backup';
import { emptySide, leavesOf } from '../src/lib/groups';
import { ROOT_ID, Repertoire, Side, addMove, pathTo } from '../src/lib/repertoire';
import { recordDrillAnswer } from '../src/lib/srs';
import { troubleLines, troubleSpots, troubleTitle } from '../src/lib/trouble';

function build(side: Side, line: string): Repertoire {
  let rep = emptySide(side, 0);
  const chess = new Chess();
  let id = ROOT_ID;
  for (const san of line.split(' ')) {
    const m = chess.move(san);
    const res = addMove(rep, id, { from: m.from, to: m.to }, 0)!;
    rep = res.rep;
    id = res.nodeId;
  }
  return rep;
}
const LINE = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3';
const rep0 = build('w', LINE);
const move = (san: string) => pathTo(rep0, leavesOf(rep0)[0]).find((n) => n.san === san)!.id;
const answer = (rep: Repertoire, id: string, ...right: boolean[]) => right.reduce((r, ok, i) => recordDrillAnswer(r, id, ok, 1000 + i), rep);

test('a move missed twice is a trouble spot until it is right three times in a row', () => {
  const c3 = move('c3');
  assert.equal(troubleSpots([answer(rep0, c3, false)]).length, 0);
  let rep = answer(rep0, c3, false, false);
  assert.deepEqual(troubleSpots([rep]), [{ side: 'w', nodeId: c3, misses: 2 }]);
  // The right answers count though the move is not due again yet.
  rep = answer(rep, c3, true, true);
  assert.equal(troubleSpots([rep]).length, 1);
  assert.equal(troubleSpots([answer(rep, c3, true)]).length, 0);
  // Another miss starts the count again.
  const again = answer(rep, c3, false, true, true);
  assert.equal(troubleSpots([again]).length, 1);
  assert.equal(troubleSpots([answer(again, c3, true)]).length, 0);
});

test('counting right answers leaves the review schedule alone', () => {
  const c3 = move('c3');
  const missed = answer(rep0, c3, false);
  const { rights, ...schedule } = answer(missed, c3, true).cards[c3];
  const { rights: before, ...same } = missed.cards[c3];
  assert.deepEqual(schedule, same);
  assert.deepEqual([before, rights], [0, 1]);
});

test('records from before right answers were counted use their reviews', () => {
  const c3 = move('c3');
  const old = (reps: number): Repertoire => ({ ...rep0, cards: { ...rep0.cards, [c3]: { due: 0, interval: 1, ease: 2, reps, lapses: 4 } } });
  assert.equal(troubleSpots([old(1)]).length, 1);
  assert.equal(troubleSpots([old(3)]).length, 0);
  const restored = parseBackup(backupToText(createBackup([answer(rep0, c3, false, false)], '1', 0))).repertoires;
  assert.equal(troubleSpots(restored).length, 1);
});

test('the drill takes the most missed first, starts close by and ends on the move', () => {
  const [c3, bc4] = [move('c3'), move('Bc4')];
  const rep = answer(answer(rep0, c3, false, false), bc4, false, false, false);
  const lines = troubleLines([rep, emptySide('b', 0)]);
  assert.deepEqual(lines.map((l) => l.path[l.path.length - 1]), [bc4, c3]);
  assert.deepEqual(lines.map((l) => [l.from, l.start]), [[4, 0], [6, 2]]);
  assert.equal(troubleLines([rep], 1).length, 1);
  assert.equal(troubleTitle(rep, troubleSpots([rep])[1]), 'Italian Game, 4. c3');
});
