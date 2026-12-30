/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import type { BookMove } from '../src/book/appBook';
import { emptySide, findGroup, groupStart } from '../src/lib/groups';
import type { Check } from '../src/lib/mistakes';
import { ROOT_ID, Repertoire, START_FEN, addMove } from '../src/lib/repertoire';
import {
  ENGINE_MIN_ELO,
  RATING_MAX,
  RATING_MIN,
  SparEvent,
  bookPool,
  engineMove,
  engineStrength,
  opponentChoice,
  pickBookMove,
  pliesToCheck,
  gamePgn,
  ratingScales,
  resultOf,
  reviewMoments,
  startTrack,
  trackMove,
  trunkTo,
} from '../src/lib/spar';

function lines(rep: Repertoire, ...all: string[]): Repertoire {
  for (const l of all) {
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

const r = (games: number) => ({ white: games, draws: 0, black: 0, games });
const mv = (uci: string, all: number, strong = all): BookMove => ({ uci, all: r(all), strong: r(strong) });

/** A tiny book: the start position and the position after 1. e4. */
function fakeBook(): (fen: string) => BookMove[] | undefined {
  const afterE4 = new Chess();
  afterE4.move('e4');
  const table: Record<string, BookMove[]> = {
    [START_FEN]: [mv('e2e4', 60, 10), mv('d2d4', 40, 90)],
    [afterE4.fen()]: [mv('c7c6', 30), mv('c7c5', 70)],
  };
  return (fen) => table[fen];
}

function sequence(values: number[]) {
  let i = 0;
  return () => values[i++ % values.length];
}

test('ratings: rough equivalents rise with the slider, FIDE from 1400', () => {
  let prev = ratingScales(RATING_MIN);
  assert.equal(prev.fide, null);
  for (let l = RATING_MIN + 100; l <= RATING_MAX; l += 100) {
    const s = ratingScales(l);
    assert.ok(s.chesscom >= prev.chesscom);
    if (s.fide !== null) assert.ok(s.fide >= 1400 && (prev.fide === null || s.fide >= prev.fide));
    prev = s;
  }
  assert.equal(ratingScales(1200).fide, null);
  assert.deepEqual(ratingScales(1300), { lichess: 1300, chesscom: 800, fide: 1400 });
  assert.deepEqual(ratingScales(2000), { lichess: 2000, chesscom: 1900, fide: 1850 });
  assert.equal(bookPool(1900), 'all');
  assert.equal(bookPool(2000), 'strong');
});

test("engine strength: Stockfish's weakest setting, with slips below it", () => {
  const weak = engineStrength(800);
  assert.equal(weak.elo, ENGINE_MIN_ELO);
  assert.ok(weak.slip > 0.4);
  const strong = engineStrength(2400);
  assert.ok(strong.elo > 2000 && strong.slip === 0);
  assert.equal(engineMove(['a', 'b', 'c'], strong, () => 0), 'a');
  assert.equal(engineMove(['a', 'b', 'c'], weak, sequence([0, 0.99])), 'c');
  assert.equal(engineMove(['a', 'b', 'c'], weak, () => 0.99), 'a');
});

test('book moves are picked as often as they were played', () => {
  const moves = [mv('e2e4', 60, 10), mv('d2d4', 40, 90)];
  assert.equal(pickBookMove(moves, 'all', () => 0.59), 'e2e4');
  assert.equal(pickBookMove(moves, 'all', () => 0.61), 'd2d4');
  assert.equal(pickBookMove(moves, 'strong', () => 0.09), 'e2e4');
  assert.equal(pickBookMove(moves, 'strong', () => 0.11), 'd2d4');
  assert.equal(pickBookMove([mv('e2e4', 0, 0)], 'all', () => 0.5), undefined);
});

test('the opponent follows the trunk, then the book while you are in your lines, then Stockfish', () => {
  const lookup = fakeBook();
  const rep = lines(emptySide('b'), 'e4 c6 d4 d5', 'd4 d5');
  const caro = findGroup(rep, 'Caro-Kann Defense')!;
  const trunk = trunkTo(rep, groupStart(rep, caro));
  assert.deepEqual(trunk, ['e2e4', 'c7c6', 'd2d4', 'd7d5']);
  const base = { rep, lookup, pool: 'all' as const, rand: () => 0.9 };
  // On the trunk: 1. e4 even though the dice say 1. d4.
  assert.deepEqual(opponentChoice({ ...base, nodeId: ROOT_ID, fen: START_FEN, ply: 0, trunk }), { kind: 'trunk', uci: 'e2e4' });
  // Random (no trunk): from the book.
  assert.deepEqual(opponentChoice({ ...base, nodeId: ROOT_ID, fen: START_FEN, ply: 0, trunk: [] }), { kind: 'book', uci: 'd2d4' });
  // Out of your lines: Stockfish.
  assert.deepEqual(opponentChoice({ ...base, nodeId: null, fen: START_FEN, ply: 0, trunk: [] }), { kind: 'engine' });
  // A position the book lacks: one of your prepared replies.
  const c = new Chess();
  c.move('e4');
  c.move('c6');
  const afterC6 = rep.nodes[rep.nodes[rep.nodes[ROOT_ID].children[0]].children[0]];
  const pick = opponentChoice({ ...base, nodeId: afterC6.id, fen: c.fen(), ply: 2, trunk: [] });
  assert.deepEqual(pick, { kind: 'book', uci: 'd2d4' });
});

test('the game is followed through your lines, noting where it leaves them', () => {
  const lookup = fakeBook();
  const rep = lines(emptySide('b'), 'e4 c6 d4 d5');
  let t = startTrack(rep);
  const chess = new Chess();
  const play = (san: string) => {
    const fen = chess.fen();
    const ply = chess.history().length;
    const m = chess.move(san);
    t = trackMove(rep, t, fen, ply, m.from + m.to, lookup, 'all');
  };
  play('e4');
  assert.ok(Math.abs(t.chance! - 0.6) < 1e-12);
  play('c6');
  assert.equal(t.knew, 1);
  assert.notEqual(t.nodeId, null);
  play('Nc3'); // Not prepared: noted, and the game is out of your lines.
  assert.equal(t.nodeId, null);
  assert.deepEqual(
    t.events.map((e) => [e.kind, e.ply]),
    [['newMove', 2]],
  );
  play('d5'); // Out of your lines: nothing more is noted.
  assert.equal(t.events.length, 1);

  // Leaving your lines with your own move, and reaching the end of a line.
  let u = startTrack(rep);
  const c2 = new Chess();
  const play2 = (san: string) => {
    const fen = c2.fen();
    const ply = c2.history().length;
    const m = c2.move(san);
    u = trackMove(rep, u, fen, ply, m.from + m.to, lookup, 'all');
  };
  play2('e4');
  play2('e5');
  assert.deepEqual(u.events[0], { kind: 'left', ply: 1, nodeId: rep.nodes[ROOT_ID].children[0], san: 'e5', expected: ['c6'] });
  let w = startTrack(rep);
  const c3 = new Chess();
  for (const san of ['e4', 'c6', 'd4', 'd5']) {
    const fen = c3.fen();
    const ply = c3.history().length;
    const m = c3.move(san);
    w = trackMove(rep, w, fen, ply, m.from + m.to, lookup, 'all');
  }
  assert.equal(w.nodeId, null);
  assert.deepEqual(w.events.map((e) => [e.kind, e.ply]), [['linesEnd', 4]]);
  assert.equal(w.knew, 2);
  // Empty lines: noted from the start.
  assert.deepEqual(startTrack(emptySide('w')).events.map((e) => e.kind), ['linesEnd']);
});

test('after a game, only moves outside your lines are checked', () => {
  const left: SparEvent = { kind: 'left', ply: 4, nodeId: 'x', san: 'a3', expected: ['Nc3'] };
  assert.deepEqual(pliesToCheck(9, 'w', [left]), [4, 6, 8]);
  assert.deepEqual(pliesToCheck(9, 'b', [{ kind: 'newMove', ply: 4, nodeId: 'x', uci: 'a2a3', san: 'a3', chance: null }]), [5, 7]);
  assert.deepEqual(pliesToCheck(9, 'w', []), []);
});

test('review moments are in order, joining a mistake to the move that left the lines', () => {
  const left: SparEvent = { kind: 'left', ply: 4, nodeId: 'x', san: 'a3', expected: ['Nc3'] };
  const c = (after: number): Check => ({ before: 50, after, best: 'b1c3', line: ['Nc3'] });
  const moments = reviewMoments([left], { 10: c(20), 4: c(35), 6: c(49), 8: c(44) });
  assert.deepEqual(moments.map((m) => [m.ply, !!m.opening, !!m.mistake]), [[4, true, true], [10, false, true]]);
  // When the opponent surprised you, your own mistake is separate.
  const surprise: SparEvent = { kind: 'linesEnd', ply: 6, nodeId: 'x' };
  assert.deepEqual(reviewMoments([surprise], { 6: c(20) }).map((m) => [m.ply, !!m.opening]), [[6, true], [6, false]]);
});

test('a finished game has a result from your side', () => {
  const mate = new Chess();
  for (const m of ['f3', 'e5', 'g4', 'Qh4#']) mate.move(m);
  assert.deepEqual(resultOf(mate, 'w', []), { outcome: 'loss', how: 'by checkmate' });
  assert.equal(resultOf(mate, 'b', [])!.outcome, 'win');
  assert.equal(resultOf(new Chess(), 'w', [START_FEN]), undefined);
  const shuffle = new Chess();
  const fens = [shuffle.fen()];
  for (const m of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']) (shuffle.move(m), fens.push(shuffle.fen()));
  assert.equal(resultOf(new Chess(shuffle.fen()), 'w', fens)?.how, 'by repetition');
});

test('a game copied as PGN can be read back, with the right result', () => {
  const moves = ['f3', 'e5', 'g4', 'Qh4#'].map((san) => ({ san }));
  const date = new Date(2026, 11, 30, 12);
  const pgn = gamePgn({ side: 'b', moves, result: { outcome: 'win', how: 'by checkmate' }, date });
  const back = new Chess();
  back.loadPgn(pgn);
  assert.deepEqual(back.history(), moves.map((m) => m.san));
  const h = back.getHeaders();
  assert.deepEqual([h.Date, h.White, h.Black, h.Result], ['2026.12.30', 'OpeningForge', 'Me', '0-1']);
  assert.ok(pgn.trim().endsWith('0-1'));
  // Resigning ends it before the board does.
  const short = gamePgn({ side: 'w', opponent: 'Someone', moves: moves.slice(0, 2), result: { outcome: 'loss', how: 'by resigning' }, date });
  assert.match(short, /\[Black "OpeningForge \(as Someone\)"\]/);
  assert.ok(short.trim().endsWith('0-1'));
});
