/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOT_ID, Repertoire, START_FEN, addMove, createRepertoire } from '../src/lib/repertoire';
import { recordDrillAnswer } from '../src/lib/srs';
import { learnedCount, mainLineFen, relativeTime, trainingSummary } from '../src/lib/stats';

const DAY = 86_400_000;

function play(rep: Repertoire, ...ucis: string[]) {
  let cur = ROOT_ID;
  for (const u of ucis) {
    const res = addMove(rep, cur, { from: u.slice(0, 2), to: u.slice(2, 4) }, 0);
    if (!res) throw new Error(`illegal move ${u}`);
    rep = res.rep;
    cur = res.nodeId;
  }
  return rep;
}

test('training summary counts due moves across repertoires, most due first', () => {
  const italian = play(createRepertoire('Italian', 'w', 0), 'e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'); // 3 moves for White
  const caro = play(createRepertoire('Caro-Kann', 'b', 0), 'e2e4', 'c7c6'); // 1 move for Black
  const s = trainingSummary([caro, italian], 1000);
  assert.equal(s.due, 4);
  assert.equal(s.minutes, 1);
  assert.deepEqual(s.dueRepertoires.map((r) => [r.rep.name, r.due]), [['Italian', 3], ['Caro-Kann', 1]]);
  assert.equal(s.total, 4);
  assert.equal(s.nextReview, null);
});

test('when nothing is due, the summary gives the next review time', () => {
  let rep = play(createRepertoire('London', 'w', 0), 'd2d4');
  const card = rep.nodes[ROOT_ID].children[0];
  rep = recordDrillAnswer(rep, card, true, 0);
  const s = trainingSummary([rep], 1000);
  assert.equal(s.due, 0);
  assert.equal(s.minutes, 0);
  assert.ok(s.nextReview !== null && s.nextReview > 1000);
  assert.equal(learnedCount(rep), 1);
  assert.deepEqual(trainingSummary([], 0), { due: 0, minutes: 0, learned: 0, total: 0, dueRepertoires: [], nextReview: null });
});

test('main line position follows first choices, up to a limit', () => {
  const rep = play(createRepertoire('Italian', 'w', 0), 'e2e4', 'e7e5', 'g1f3');
  assert.equal(mainLineFen(createRepertoire('Empty', 'w', 0)), START_FEN);
  assert.match(mainLineFen(rep), /^rnbqkbnr\/pppp1ppp\/8\/4p3\/4P3\/5N2/);
  assert.match(mainLineFen(rep, 1), /^rnbqkbnr\/pppppppp\/8\/8\/4P3/);
});

test('relative times read naturally', () => {
  assert.equal(relativeTime(5 * 60000, 0), 'in 5 min');
  assert.equal(relativeTime(3 * 3600000, 0), 'in 3 h');
  assert.equal(relativeTime(DAY, 0), 'tomorrow');
  assert.equal(relativeTime(4 * DAY, 0), 'in 4 days');
});
