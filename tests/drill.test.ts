/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { DrillLine, allLines, dueLines, linesThrough, shuffled, swapIn } from '../src/lib/drill';
import { emptySide } from '../src/lib/groups';
import { ROOT_ID, Repertoire, Side, addMove } from '../src/lib/repertoire';
import { recordDrillAnswer } from '../src/lib/srs';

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
const sans = (rep: Repertoire, l: DrillLine) => l.path.map((id) => rep.nodes[id].san).join(' ');

test('a drill has every line once, in a random order', () => {
  const rep = build('w', 'e4 e5 Nf3', 'e4 c5 Nf3', 'e4 c6 d4', 'd4 d5 c4');
  const all = allLines(rep);
  assert.deepEqual(all.map((l) => sans(rep, l)), ['e4 e5 Nf3', 'e4 c5 Nf3', 'e4 c6 d4', 'd4 d5 c4']);
  const orders = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const order = shuffled(all);
    assert.deepEqual(new Set(order), new Set(all));
    orders.add(order.map((l) => all.indexOf(l)).join(''));
  }
  assert.ok(orders.size > 12);
  // A line with no move of the user's has nothing to drill.
  assert.deepEqual(allLines(build('b', 'e4')), []);
});

test('the review of due moves takes only the lines it needs', () => {
  let rep = build('w', 'e4 e5 Nf3', 'e4 c5 Nf3', 'e4 c6 d4');
  const all = allLines(rep);
  assert.equal(dueLines(rep, 10).length, 3);
  for (const id of all[0].path.concat(all[2].path)) if (rep.cards[id]) rep = recordDrillAnswer(rep, id, true, 10);
  assert.deepEqual(dueLines(rep, 20).map((l) => sans(rep, l)), ['e4 c5 Nf3']);
});

test('a due move that lines share makes one of them due, not all', () => {
  let rep = build('w', 'e4 e5 Nf3', 'e4 c5 Nf3', 'e4 c6 d4');
  const all = allLines(rep);
  for (const l of all) for (const id of l.path) if (rep.cards[id]) rep = recordDrillAnswer(rep, id, true, 10);
  assert.equal(dueLines(rep, 20).length, 0);
  rep = recordDrillAnswer(rep, all[0].path[0], false, 20);
  assert.deepEqual(dueLines(rep, 20 + 11 * 60_000).map((l) => sans(rep, l)), ['e4 e5 Nf3']);
});

test('drilling a position starts there', () => {
  const rep = build('w', 'e4 e5 Nf3 Nc6 Bc4', 'e4 c5');
  const [line] = allLines(rep);
  const through = linesThrough(rep, [line.path[1], 'gone', line.path[4]]);
  assert.deepEqual(through, [{ side: 'w', path: line.path, from: 2 }]);
});

test('playing another saved move swaps lines without losing one', () => {
  const rep = build('w', 'e4 e5 Nf3', 'e4 e5 Bc4', 'e4 c5 Nf3');
  const lines = allLines(rep);
  const bc4 = lines[1].path[2];
  const swapped = swapIn(lines, 0, 2, bc4)!;
  assert.deepEqual(swapped.map((l) => sans(rep, l)), ['e4 e5 Bc4', 'e4 e5 Nf3', 'e4 c5 Nf3']);
  // Once that line has been played, there is nothing to swap in.
  assert.equal(swapIn(swapped, 1, 2, bc4), null);
});
