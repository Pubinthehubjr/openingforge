/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { emptySide } from '../src/lib/groups';
import { PlayedGame, fetchGames, parseGame } from '../src/lib/lichess';
import { habitMove, habitsOf, scout, usualMoves, usualRating } from '../src/lib/opponent';
import { ROOT_ID, Repertoire, START_FEN, Side, addMove } from '../src/lib/repertoire';
import { nearestRating, opponentChoice } from '../src/lib/spar';

let n = 0;
const game = (side: Side, moves: string, rating = 1800): PlayedGame => {
  const me = { user: { id: 'rival', name: 'Rival' }, rating };
  const them = { user: { id: 'x', name: 'X' }, rating: 1000 };
  const raw = { id: `g${++n}`, variant: 'standard', speed: 'blitz', createdAt: n, moves, players: side === 'w' ? { white: me, black: them } : { white: them, black: me } };
  return parseGame(JSON.stringify(raw), 'rival')!;
};
const fenAfter = (moves: string) => {
  const c = new Chess();
  for (const san of moves.split(' ')) c.move(san);
  return c.fen();
};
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

const games = [
  game('b', 'e4 c5 Nf3 d6 d4 cxd4'),
  game('b', 'e4 c5 Nf3 d6 Bb5 Bd7'),
  game('b', 'e4 e5 Nf3 Nc6'),
  game('b', 'Nf3 c5 e4 Nc6'),
  game('w', 'd4 d5 Bf4'),
];

test('their moves are counted by position, only as the colour they had', () => {
  const black = habitsOf(games, 'b');
  assert.deepEqual(usualMoves(black, fenAfter('e4')).map((c) => [c.san, c.games]), [['c5', 2], ['e5', 1]]);
  assert.deepEqual(usualMoves(black, fenAfter('e4 c5 Nf3')).map((c) => [c.san, c.games]), [['d6', 2], ['Nc6', 1]], 'another move order counts');
  assert.deepEqual(usualMoves(black, START_FEN), []);
  assert.equal(usualMoves(habitsOf(games, 'w'), START_FEN)[0].san, 'd4');
});

test('they play what they usually play, as often as they do', () => {
  const black = habitsOf(games, 'b');
  assert.equal(habitMove(black, fenAfter('e4'), () => 0), 'c7c5');
  assert.equal(habitMove(black, fenAfter('e4'), () => 0.99), 'e7e5');
  assert.equal(habitMove(black, fenAfter('a4'), () => 0), undefined);
});

test('sparring uses their moves first, in or out of the lines, then goes on as usual', () => {
  const rep = build('w', 'e4 e5 Nf3');
  const base = { rep, trunk: ['e2e4', 'e7e5'], lookup: () => null, pool: 'all' as const, rand: () => 0, habits: habitsOf(games, 'b') };
  const e4 = rep.nodes[ROOT_ID].children[0];
  assert.deepEqual(opponentChoice({ ...base, nodeId: e4, fen: fenAfter('e4'), ply: 1 }), { kind: 'habit', uci: 'c7c5' });
  assert.deepEqual(opponentChoice({ ...base, nodeId: null, fen: fenAfter('e4 c5 Nf3'), ply: 3 }), { kind: 'habit', uci: 'd7d6' });
  assert.deepEqual(opponentChoice({ ...base, nodeId: null, fen: fenAfter('e4 c5 a3'), ply: 3 }), { kind: 'engine' });
  assert.deepEqual(opponentChoice({ ...base, habits: undefined, nodeId: e4, fen: fenAfter('e4'), ply: 1 }), { kind: 'trunk', uci: 'e7e5' });
});

test('scouting shows how they play against these lines, and what has no answer', () => {
  const s = scout(games, [build('w', 'e4 e5 Nf3', 'e4 c5 Nf3 Nc6 d4'), emptySide('b')]);
  assert.equal(s.opens[0].san, 'd4');
  assert.deepEqual(s.answers.map((a) => [a.to, a.choices[0].san, Math.round(100 * a.choices[0].share)]), [['e4', 'c5', 67]]);
  assert.equal(s.unready[0].sans.join(' '), 'e4 c5 Nf3 d6');
  assert.equal(s.unready[0].games.length, 2);
  assert.equal(s.unready[0].side, 'w');
  assert.deepEqual(scout(games, [emptySide('w'), emptySide('b')]).unready, []);
});

test('their usual rating is the middle of the latest, as the nearest strength on offer', () => {
  assert.equal(usualRating([game('w', 'e4', 1500), game('w', 'e4', 1700), game('b', 'e4', 2400)]), 1700);
  assert.equal(usualRating([]), null);
  assert.deepEqual([1849, 1851, 500, 3100].map(nearestRating), [1800, 1900, 800, 2600]);
});

test('Lichess is asked for one thing at a time, and an error does not hold up the next', async () => {
  let open = 0;
  let most = 0;
  const get = (async (url: string) => {
    most = Math.max(most, ++open);
    await new Promise((r) => setTimeout(r, 5));
    open--;
    return url.includes('missing') ? { ok: false, status: 404 } : { ok: true, status: 200, text: async () => '' };
  }) as unknown as typeof fetch;
  const all = await Promise.allSettled(['a1', 'missing', 'b2'].map((u) => fetchGames(u, { max: 1, bullet: false }, undefined, get)));
  assert.deepEqual(all.map((r) => r.status), ['fulfilled', 'rejected', 'fulfilled']);
  assert.equal(most, 1);
});
