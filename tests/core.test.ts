/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOT_ID,
  addMove,
  createRepertoire,
  deleteNode,
  exportPgn,
  importPgn,
  isUserMove,
  pathTo,
  promoteNode,
  Repertoire,
} from '../src/lib/repertoire';
import { dueCount, extendLine, pickDrillLine, recordDrillAnswer, review } from '../src/lib/srs';

function play(rep: Repertoire, parent: string, ...ucis: string[]) {
  let cur = parent;
  for (const u of ucis) {
    const res = addMove(rep, cur, { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    if (!res) throw new Error(`illegal move ${u}`);
    rep = res.rep;
    cur = res.nodeId;
  }
  return { rep, id: cur };
}

test('adding moves builds a tree and creates cards only for the user side', () => {
  let rep = createRepertoire('Italian', 'w', 0);
  ({ rep } = play(rep, ROOT_ID, 'e2e4', 'e7e5', 'g1f3'));
  assert.equal(Object.keys(rep.nodes).length, 4);
  assert.equal(Object.keys(rep.cards).length, 2); // e4 and Nf3
  const e4 = rep.nodes[ROOT_ID].children[0];
  assert.equal(rep.nodes[e4].san, 'e4');
  assert.ok(isUserMove(rep, e4));
  // Same move again reuses the node
  const again = addMove(rep, ROOT_ID, { from: 'e2', to: 'e4' })!;
  assert.equal(again.rep, rep);
  assert.equal(again.nodeId, e4);
  // Illegal move
  assert.equal(addMove(rep, ROOT_ID, { from: 'e2', to: 'e5' }), null);
});

test('branches, promote and delete', () => {
  let rep = createRepertoire('Black vs e4', 'b', 0);
  let a, b;
  ({ rep, id: a } = play(rep, ROOT_ID, 'e2e4', 'c7c5'));
  const e4 = rep.nodes[ROOT_ID].children[0];
  ({ rep, id: b } = play(rep, e4, 'e7e6'));
  assert.deepEqual(rep.nodes[e4].children, [a, b]);
  assert.equal(Object.keys(rep.cards).length, 2);
  rep = promoteNode(rep, b);
  assert.deepEqual(rep.nodes[e4].children, [b, a]);
  rep = deleteNode(rep, b);
  assert.deepEqual(rep.nodes[e4].children, [a]);
  assert.equal(rep.cards[b], undefined);
  assert.equal(pathTo(rep, a).map((n) => n.san).join(' '), 'e4 c5');
});

test('PGN export writes variations and import merges lines', () => {
  let rep = createRepertoire('Test', 'w', 0);
  ({ rep } = play(rep, ROOT_ID, 'e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'));
  const e4 = rep.nodes[ROOT_ID].children[0];
  ({ rep } = play(rep, e4, 'c7c5', 'g1f3'));
  const pgn = exportPgn(rep);
  assert.match(pgn, /1\. e4 e5 \(1\.\.\. c5 2\. Nf3\) 2\. Nf3 Nc6 3\. Bc4 \*/);

  const fresh = createRepertoire('Imported', 'w', 0);
  const res = importPgn(fresh, '[Event "x"]\n\n1. e4 e5 (1... c5) 2. Nf3 {main} Nc6 3. Bb5 *');
  assert.equal(res.added, 5);
  const res2 = importPgn(res.rep, '1. e4 e5 2. Nf3 Nc6 3. Bc4');
  assert.equal(res2.added, 1);
  const nc6 = res2.rep.nodes[res2.lastNodeId].parentId!;
  assert.equal(res2.rep.nodes[nc6].children.length, 2);
});

test('spaced repetition schedule', () => {
  const day = 86_400_000;
  let c = { due: 0, interval: 0, ease: 2.5, reps: 0, lapses: 0 };
  c = review(c, true, 0);
  assert.equal(c.interval, 1);
  assert.equal(c.due, day);
  c = review(c, true, day);
  assert.equal(c.interval, 3);
  c = review(c, true, 4 * day);
  assert.equal(c.interval, Math.round(3 * 2.6));
  c = review(c, false, 10 * day);
  assert.equal(c.reps, 0);
  assert.equal(c.lapses, 1);
  assert.equal(c.due, 10 * day + 600_000);
});

test('drill lines prefer due moves and only due cards advance', () => {
  let rep = createRepertoire('Test', 'w', 0);
  let left, right;
  ({ rep, id: left } = play(rep, ROOT_ID, 'e2e4', 'e7e5', 'g1f3'));
  const e4 = rep.nodes[ROOT_ID].children[0];
  ({ rep, id: right } = play(rep, e4, 'c7c5', 'b1c3'));
  const now = Date.now() + 1000;
  assert.equal(dueCount(rep, now), 3);
  // Learn e4 and the Nf3 line so only Nc3 is due
  for (const id of [e4, left]) rep = recordDrillAnswer(rep, id, true, now);
  assert.equal(dueCount(rep, now), 1);
  for (let i = 0; i < 20; i++) {
    const line = pickDrillLine(rep, now, Math.random, true);
    assert.equal(line[line.length - 1], right);
  }
  // Correct answer on a card that is not due changes nothing
  const before = rep.cards[left];
  rep = recordDrillAnswer(rep, left, true, now);
  assert.equal(rep.cards[left], before);
  // Wrong answer always reschedules
  rep = recordDrillAnswer(rep, left, false, now);
  assert.equal(rep.cards[left].lapses, 1);
  assert.deepEqual(extendLine(rep, left), []);
  assert.deepEqual(pickDrillLine(createRepertoire('e', 'w'), now), []);
});
