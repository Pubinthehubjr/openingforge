/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { emptySide, findGroup, leavesOf } from '../src/lib/groups';
import { ROOT_ID, Repertoire, addMove, pathTo } from '../src/lib/repertoire';
import {
  RECOMMENDED,
  SIZES,
  addRecommended,
  findRecommended,
  linesOf,
  ownLinesAmong,
  planRecommended,
} from '../src/lib/recommended';

function withLines(rep: Repertoire, ...lines: string[]): Repertoire {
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
const sansOf = (rep: Repertoire) => leavesOf(rep).map((l) => pathTo(rep, l).map((n) => n.san).join(' '));

test('every opening is legal, ends on your move, answers each position one way, and grows with its size', () => {
  assert.equal(new Set(RECOMMENDED.map((o) => o.id)).size, RECOMMENDED.length);
  for (const o of RECOMMENDED) {
    const counts = SIZES.map((s) => linesOf(o, s.min).length);
    assert.ok(counts[0] > 5 && counts[0] < counts[1] && counts[1] < counts[2], `${o.name}: ${counts}`);
    for (const size of SIZES) {
      const plan = planRecommended(emptySide(o.side, 0), o, size.min);
      assert.equal(plan.kept, 0, o.name);
      assert.equal(plan.lines.length, linesOf(o, size.min).length, o.name);
      assert.equal(plan.newLines, plan.lines.length);
      for (const l of plan.lines) assert.equal(l.length % 2, o.side === 'w' ? 1 : 0, o.name);
    }
    const rep = addRecommended(emptySide(o.side, 0), planRecommended(emptySide(o.side, 0), o, 0), 0);
    for (const n of Object.values(rep.nodes)) {
      if ((n.fen.split(' ')[1] === 'w') === (o.side === 'w')) assert.equal(n.children.length, 1, `${o.name}: ${n.fen}`);
    }
    // One card for each of your moves.
    const mine = Object.values(rep.nodes).filter((n) => n.parentId && rep.nodes[n.parentId].fen.split(' ')[1] === o.side);
    assert.deepEqual(new Set(Object.keys(rep.cards)), new Set(mine.map((n) => n.id)));
  }
});

const caro = findRecommended('caro-kann')!;

test('adding twice changes nothing, and a bigger size adds only what is missing', () => {
  const small = addRecommended(emptySide('b', 0), planRecommended(emptySide('b', 0), caro, 1 / 50), 0);
  const again = planRecommended(small, caro, 1 / 50);
  assert.equal(again.newLines, 0);
  assert.equal(Object.keys(addRecommended(small, again, 0).nodes).length, Object.keys(small.nodes).length);
  const both = addRecommended(small, planRecommended(small, caro, 0), 0);
  const deep = addRecommended(emptySide('b', 0), planRecommended(emptySide('b', 0), caro, 0), 0);
  assert.deepEqual(new Set(sansOf(both)), new Set(sansOf(deep)));
  for (const id of Object.keys(small.nodes)) assert.equal(both.nodes[id].uci, small.nodes[id].uci);
});

test('your own move stays where it differs, and the lines stop before it', () => {
  // The recommended answer to 3. e5 is 3...Bf5; this player likes 3...c5.
  const own = withLines(emptySide('b', 0), 'e4 c6 d4 d5 e5 c5');
  const plan = planRecommended(own, caro, 0);
  assert.equal(plan.kept, 1);
  const lines = sansOf(addRecommended(own, plan, 0));
  assert.ok(lines.includes('e4 c6 d4 d5 e5 c5'));
  assert.ok(!lines.some((l) => l.startsWith('e4 c6 d4 d5 e5 Bf5')));
  assert.ok(lines.some((l) => l.startsWith('e4 c6 d4 d5 exd5 cxd5')));
});

test('the moves that make the opening are added beside your other openings', () => {
  const french = withLines(emptySide('b', 0), 'e4 e6 d4 d5');
  assert.equal(planRecommended(french, caro, 0).lines.length, linesOf(caro, 0).length);
  const gambit = withLines(emptySide('w', 0), 'd4 d5 c4 e6 Nc3', 'd4 Nf6 c4');
  const london = planRecommended(gambit, findRecommended('london')!, 0);
  assert.ok(london.lines.some((l) => l.map((m) => m.san).join(' ').startsWith('d4 d5 Bf4 Nf6')));
});

test('a line stops on your move when only the reply before your own answer is left', () => {
  const own = withLines(emptySide('b', 0), 'e4 c6 d4 d5 e5 c5');
  for (const l of planRecommended(own, caro, 0).lines) assert.equal(l.length % 2, 0);
});

test('removing an opening warns of lines that were not recommended', () => {
  const added = addRecommended(emptySide('b', 0), planRecommended(emptySide('b', 0), caro, 0), 0);
  const name = 'Caro-Kann Defense';
  assert.equal(ownLinesAmong(added, findGroup(added, name)!), 0);
  const mixed = withLines(added, 'e4 c6 a4 d5');
  assert.equal(ownLinesAmong(mixed, findGroup(mixed, name)!), 1);
  // With only your own lines there is nothing to tell apart.
  const own = withLines(emptySide('b', 0), 'e4 c6 a4 d5');
  assert.equal(ownLinesAmong(own, findGroup(own, name)!), 0);
});
