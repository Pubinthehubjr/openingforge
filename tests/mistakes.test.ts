/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { emptySide } from '../src/lib/groups';
import {
  Check, Evaluate, FIRST_DEPTH, SECOND_DEPTH, checkMove, countWithin, findMistakes, levelOf, movesToCheck, winningChances,
} from '../src/lib/mistakes';
import { ROOT_ID, Repertoire, START_FEN, Side, addMove } from '../src/lib/repertoire';

function side(s: Side, ...lines: string[]): Repertoire {
  let rep = emptySide(s, 0);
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

/** An engine that prefers `best` (worth `cp`) and rates any other move `other`, noting each search. */
function engine(best: string, cp: number, other: number, log: string[] = []): Evaluate {
  return async (_fen, { depth, only }) => {
    log.push(`${depth}${only ? ` ${only}` : ''}`);
    return { cp: only ? other : cp, best: only ?? best, line: [] };
  };
}

test('winning chances are from the player\'s side', () => {
  assert.equal(winningChances({ cp: 0 }, 'w'), 50);
  assert.ok(winningChances({ cp: 100 }, 'w') > 58 && winningChances({ cp: 100 }, 'b') < 42);
  assert.equal(winningChances({ mate: 3 }, 'w'), 100);
  assert.equal(winningChances({ mate: -3 }, 'w'), 0);
  assert.equal(winningChances({ mate: -3 }, 'b'), 100);
});

test('the best move needs one search, a good one two, a doubtful one a deeper look', async () => {
  let log: string[] = [];
  assert.equal(levelOf((await checkMove(engine('e2e4', 30, 0, log), START_FEN, 'e2e4', 'w'))!), null);
  assert.deepEqual(log, [`${FIRST_DEPTH}`]);
  log = [];
  assert.equal(levelOf((await checkMove(engine('e2e4', 30, 20, log), START_FEN, 'd2d4', 'w'))!), null);
  assert.deepEqual(log, [`${FIRST_DEPTH}`, `${FIRST_DEPTH} d2d4`]);
  log = [];
  const bad = (await checkMove(engine('e2e4', 30, -129, log), START_FEN, 'g2g4', 'w'))!;
  assert.equal(levelOf(bad), 'mistake');
  assert.equal(bad.best, 'e2e4');
  assert.deepEqual(log, [`${FIRST_DEPTH}`, `${FIRST_DEPTH} g2g4`, `${SECOND_DEPTH}`, `${SECOND_DEPTH} g2g4`]);
});

test('levels match openings measured with the app\'s engine', async () => {
  const level = async (s: Side, cp: number, other: number) => levelOf((await checkMove(engine('a', cp, other), START_FEN, 'b', s))!);
  assert.equal(await level('w', 29, -19), null); // 1. b3
  assert.equal(await level('w', 13, -7), null); // Evans Gambit
  assert.equal(await level('w', 34, -49), 'risky'); // King's Gambit
  assert.equal(await level('b', 25, 131), 'mistake'); // Englund Gambit
  assert.equal(await level('b', 33, 170), 'mistake'); // Damiano Defence
  assert.equal(await level('w', 29, -350), 'blunder'); // 3. Nxe5 giving up a knight
  // Black being better is not a mistake by Black.
  assert.equal(await level('b', -200, -190), null);
});

test('stops quietly if another search takes over', async () => {
  assert.equal(await checkMove(async () => null, START_FEN, 'e2e4', 'w'), null);
  let n = 0;
  assert.equal(await checkMove(async () => (n++ ? null : { cp: 0, best: 'e2e4', line: [] }), START_FEN, 'd2d4', 'w'), null);
});

test('checks only your own moves, and a position reached twice only once', () => {
  const white = side('w', 'd4 d5 c4 e6 Nc3', 'c4 e6 d4 d5 Nc3');
  const moves = movesToCheck([white, side('b', 'e4 c6 d4 d5')]);
  assert.equal(moves.filter((m) => m.side === 'b').length, 2);
  const nc3 = moves.filter((m) => m.uci === 'b1c3');
  assert.equal(nc3.length, 1);
  assert.equal(nc3[0].nodeIds.length, 2);
  assert.equal(moves[0].fen, START_FEN);
});

test('lists doubtful moves worst first, and counts what removing one takes', () => {
  const rep = side('w', 'e4 e5 Nf3 Nc6 Nxe5 Nxe5 d4', 'g4 d5 Bg2');
  const moves = movesToCheck([rep]);
  const c = (before: number, after: number): Check => ({ before, after, best: 'a', line: [] });
  const checks = Object.fromEntries(moves.map((m) => [m.key, c(50, m.uci === 'g2g4' ? 38 : m.uci === 'f3e5' ? 20 : 49)]));
  const found = findMistakes([rep], moves, checks);
  assert.deepEqual(found.map((m) => [m.sans.at(-1), m.level]), [['Nxe5', 'blunder'], ['g4', 'mistake']]);
  assert.equal(countWithin(rep, found[0].nodeIds), 3);
  assert.deepEqual(findMistakes([rep], moves, {}), []);
});
