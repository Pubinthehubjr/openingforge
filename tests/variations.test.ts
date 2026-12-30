/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { backupToText, createBackup, parseBackup } from '../src/lib/backup';
import { allLines, linesEnding } from '../src/lib/drill';
import { emptySide, findGroup, groupView } from '../src/lib/groups';
import { mergeRecords } from '../src/lib/punishRound';
import { mergeBests, raceLines } from '../src/lib/race';
import { ROOT_ID, Repertoire, Side, addMove, isUserMove } from '../src/lib/repertoire';
import { RECOMMENDED, linesOf } from '../src/lib/recommended';
import { variationsOf } from '../src/lib/variations';

function build(side: Side, ...lines: string[]): Repertoire {
  let rep = emptySide(side, 0);
  for (const l of lines) {
    const chess = new Chess();
    let id = ROOT_ID;
    for (const san of l.split(' ')) {
      const m = chess.move(san);
      const res = addMove(rep, id, { from: m.from, to: m.to }, 0)!;
      rep = res.rep;
      id = res.nodeId;
    }
  }
  return rep;
}
const caro = build('b', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6', 'e4 c6 d4 d5 e5 Bf5 h4 h5', 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6', 'e4 c6');
const group = findGroup(caro, 'Caro-Kann Defense')!;

test('lines are sorted by variation, with what sets each apart', () => {
  const v = variationsOf(caro, group);
  assert.deepEqual(v.map((x) => [x.name, x.lines.length]), [['Advance Variation', 2], ['Exchange Variation', 1]]);
  assert.deepEqual(v[0].lines.map((l) => l.name), ['Short Variation', 'Tal Variation']);
  assert.deepEqual(v[0].lines.map((l) => l.moves), ['4. Nf3 e6', '4. h4 h5']);
  assert.match(v[1].lines[0].moves, /^1\. e4 c6 2\. d4 d5 3\. exd5/, 'a line alone shows all of it');
});

test('every line of every recommended opening is in exactly one variation, and there are not too many', () => {
  for (const o of RECOMMENDED) {
    let rep = emptySide(o.side, 0);
    for (const l of linesOf(o, 0)) {
      let at = ROOT_ID;
      for (const u of l) {
        const r = addMove(rep, at, { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }, 0)!;
        rep = r.rep;
        at = r.nodeId;
      }
    }
    const g = findGroup(rep, o.name);
    if (!g) continue;
    const v = variationsOf(rep, g);
    assert.deepEqual(v.flatMap((x) => x.lines.map((l) => l.leaf)).sort(), [...g.leaves].sort());
    assert.ok(v.length <= 20, `${o.name}: ${v.length}`);
    assert.ok(v.every((x) => x.lines.every((l) => l.moves)), o.name);
  }
});

test('drilling chosen lines plays only those', () => {
  const view = groupView(caro, group);
  const { lines } = variationsOf(caro, group)[0];
  assert.deepEqual(linesEnding(view, lines.map((l) => l.leaf)).map((l) => l.path.at(-1)), lines.map((l) => l.leaf));
  assert.equal(linesEnding(view, ['gone']).length, 0);
});

test('a race starts where the lines part, and always leaves a move to play', () => {
  const lines = allLines(groupView(caro, group));
  for (const l of raceLines([caro], lines, () => 0.5)) {
    assert.ok(l.start! >= 3, 'not from 1. e4 each time');
    assert.ok(l.path.slice(l.start).some((id) => isUserMove(caro, id)));
  }
  const one = build('w', 'e4 e5 Nf3');
  assert.equal(raceLines([one], allLines(one))[0].start, 0, 'a line alone is played from the start');
  // One line ends where another goes on.
  const nested = build('w', 'e4 e5 Nf3', 'e4 e5 Nf3 Nc6 Bb5', 'e4 e5 Nf3 d6 d4');
  for (const l of raceLines([nested], allLines(nested))) assert.ok(l.path.slice(l.start).some((id) => isUserMove(nested, id)));
});

test('backups keep race scores and Punish progress, and merging keeps the best and the latest', () => {
  const races = { all: 40, 'b:Caro-Kann Defense': 22 };
  const punished = { k: { right: 2, at: 100 } };
  const back = parseBackup(backupToText(createBackup([emptySide('w')], '1', 1, { races, punished })));
  assert.deepEqual([back.races, back.punished], [races, punished]);
  const old = parseBackup(backupToText(createBackup([emptySide('w')], '1')));
  assert.deepEqual([old.races, old.punished], [{}, {}]);
  const odd = parseBackup(JSON.stringify({ ...back, races: { a: 'x', b: -1, c: 3 }, punished: { a: 1, b: { right: 'x', at: 1 } } }));
  assert.deepEqual([odd.races, odd.punished], [{ c: 3 }, {}]);
  assert.deepEqual(mergeBests({ a: 5, b: 1 }, { a: 3, b: 9 }), { a: 5, b: 9 });
  assert.deepEqual(mergeRecords({ a: { right: 1, at: 5 }, b: { right: 1, at: 5 } }, { a: { right: 0, at: 9 }, b: { right: 3, at: 2 } }), { a: { right: 0, at: 9 }, b: { right: 1, at: 5 } });
});
