/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import type { BookMove } from '../src/book/appBook';
import { coverage, coverageLabel } from '../src/book/coverage';
import { emptySide, findGroup } from '../src/lib/groups';
import { positionKey } from '../src/lib/lichess';
import { ROOT_ID, Repertoire, addMove } from '../src/lib/repertoire';

/** A book of these games, each played `n` times. */
function bookOf(games: Record<string, number>) {
  const positions = new Map<string, Map<string, BookMove>>();
  for (const [line, n] of Object.entries(games)) {
    const chess = new Chess();
    for (const san of line.split(' ')) {
      const key = positionKey(chess.fen());
      const m = chess.move(san);
      const moves = positions.get(key) ?? new Map();
      const move = moves.get(m.from + m.to) ?? { uci: m.from + m.to, all: { games: 0 }, strong: { games: 0 } };
      move.all.games += n;
      positions.set(key, moves.set(m.from + m.to, move));
    }
  }
  return (fen: string) => {
    const moves = positions.get(positionKey(fen));
    return moves ? [...moves.values()] : null;
  };
}

function withLines(side: 'w' | 'b', ...lines: string[]): Repertoire {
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
const cover = (rep: Repertoire, name: string, book: ReturnType<typeof bookOf>) => coverage(rep, findGroup(rep, name)!, book);

const A = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6';
const B = 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O d6';
const C = 'e4 e5 Nf3 Nc6 Bc4 h6 O-O Nf6 d3 d6';
const book = bookOf({ [A]: 50, [B]: 30, [C]: 20, 'e4 c5 Nf3': 900 });
const upTo5 = (l: string) => l.split(' ').slice(0, 9).join(' ');

test('coverage adds up the replies you have an answer to, and ignores games that never reach the opening', () => {
  assert.deepEqual(cover(withLines('w', upTo5(A)), 'Italian Game', book), { share: 0.5, to: 5 });
  const two = cover(withLines('w', upTo5(A), upTo5(B)), 'Italian Game', book)!;
  assert.ok(Math.abs(two.share - 0.8) < 1e-9);
  assert.equal(cover(withLines('w', upTo5(A), upTo5(B), upTo5(C)), 'Italian Game', book)!.share.toFixed(6), '1.000000');
});

test('a line that stops too early does not count, nor one where your move is missing', () => {
  assert.equal(cover(withLines('w', 'e4 e5 Nf3 Nc6 Bc4'), 'Italian Game', book)!.share, 0);
  assert.equal(cover(withLines('w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6'), 'Italian Game', book)!.share, 0);
  // Longer than needed is no better.
  assert.equal(cover(withLines('w', `${upTo5(A)} d6 O-O`), 'Italian Game', book)!.share, 0.5);
});

test('ways into an opening count by how often they come up', () => {
  const london = bookOf({ 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6': 75, 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O h3 d6': 25 });
  const one = withLines('w', 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3', 'd4 Nf6 Bf4');
  assert.ok(Math.abs(cover(one, 'London System', london)!.share - 0.75) < 1e-9);
});

test('positions too rare for the book count as prepared, and lines without a name have no score', () => {
  const short = bookOf({ 'e4 e5 Nf3 Nc6 Bc4 Bc5': 10 });
  assert.equal(cover(withLines('w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3'), 'Italian Game', short)!.share, 1);
  assert.equal(coverage(withLines('w', 'e4 e5'), { side: 'w', name: 'Other lines', leaves: [], nodes: new Set() }, book), null);
});

test('the label never rounds up to 100% or down to 0%', () => {
  assert.deepEqual([0, 0.001, 0.5, 0.996, 1].map((share) => coverageLabel({ share, to: 5 })), ['0%', '1%', '50%', '99%', '100%']);
});
