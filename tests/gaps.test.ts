/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Chess } from 'chess.js';
import { AppBook } from '../src/book/appBook';
import { findGaps, gapTitle } from '../src/book/gaps';
import { emptySide, findGroup } from '../src/lib/groups';
import { ROOT_ID, Repertoire, addMove } from '../src/lib/repertoire';

const buf = gunzipSync(readFileSync(join(__dirname, 'fixtures', 'book-sample.ofb.gz')));
const book = new AppBook({ size: buf.length, read: (o, n) => buf.subarray(o, Math.min(buf.length, o + n)) });
const lookup = (fen: string) => book.movesFromFen(fen);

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

/** Share of the book's games at the position after `sans` that continued with `next`. */
function share(sans: string, next: string): number {
  const c = new Chess();
  for (const s of sans ? sans.split(' ') : []) c.move(s);
  const moves = lookup(c.fen())!;
  const m = c.move(next);
  const uci = m.from + m.to;
  const total = moves.reduce((t, x) => t + x.all.games, 0);
  return moves.find((x) => x.uci === uci)!.all.games / total;
}

test('unanswered replies are found, most likely first, with their chances', () => {
  const rep = lines(emptySide('b'), 'e4 c6 d4 d5 e5 Bf5');
  const gaps = findGaps(rep, lookup, findGroup(rep, 'Caro-Kann Defense'));
  assert.ok(gaps.length >= 2);
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i - 1].chance >= gaps[i].chance);
  assert.ok(gaps.every((g) => g.kind === 'reply'));
  // After 1. e4 c6 2. d4 d5, White's other third moves: exd5, Nc3...
  const exd5 = gaps.find((g) => g.sans.join(' ') === 'e4 c6 d4 d5 exd5')!;
  assert.ok(exd5);
  const expected = share('', 'e4') * share('e4 c6', 'd4') * share('e4 c6 d4 d5', 'exd5');
  assert.ok(Math.abs(exd5.chance - expected) < 1e-12);
  // And White's second moves other than 2. d4, such as 2. Nc3, which stay in the Caro-Kann.
  assert.ok(gaps.some((g) => g.sans.join(' ') === 'e4 c6 Nc3'));
  // 1. d4 is not a Caro-Kann gap; across all Black lines it is.
  assert.ok(!gaps.some((g) => g.sans[0] === 'd4'));
  assert.ok(findGaps(rep, lookup).some((g) => g.sans.join(' ') === 'd4'));
});

test('a line ending on the opponent\'s move is a missing move of yours; one ending on yours is finished', () => {
  const rep = lines(emptySide('b'), 'e4 c6 d4 d5 e5', 'e4 c6 d4 d5 Nc3 dxe4');
  const gaps = findGaps(rep, lookup, findGroup(rep, 'Caro-Kann Defense'));
  const mine = gaps.filter((g) => g.kind === 'yourMove');
  assert.deepEqual(mine.map((g) => g.sans.join(' ')), ['e4 c6 d4 d5 e5']);
  // After 3... dxe4 the line ends on Black's move: White's replies there are not gaps.
  assert.ok(!gaps.some((g) => g.sans.length > 6));
});

test('rare replies and positions outside the book are left out', () => {
  const rep = lines(emptySide('w'), 'e4 e5 Nf3 Nc6 Bc4');
  // Across all White lines (Black's other replies lead to other openings, so the Italian alone has none).
  assert.deepEqual(findGaps(rep, lookup, findGroup(rep, 'Italian Game')), []);
  const all = findGaps(rep, lookup, undefined, 'all', 0);
  const some = findGaps(rep, lookup, undefined, 'all', 0.01);
  assert.ok(some.length > 0 && some.length < all.length);
  assert.ok(some.every((g) => g.chance >= 0.01));
  // A line the book does not know produces no gaps past where the book stops.
  const odd = lines(emptySide('w'), 'a4 h5 Ra3 Rh6 Rg3 Rg6 Rxg6');
  assert.ok(findGaps(odd, lookup).every((g) => g.sans.length <= 4));
});

test('a gap is named by its opening and the move to answer', () => {
  const none = new Set<string>();
  const title = (rep: Repertoire, line: string, uci?: string, both = none) => {
    let nodeId = ROOT_ID;
    const sans = line.split(' ');
    for (const san of uci ? sans.slice(0, -1) : sans) nodeId = rep.nodes[nodeId].children.find((c) => rep.nodes[c].san === san)!;
    return gapTitle(rep, { kind: uci ? 'reply' : 'yourMove', nodeId, uci, sans, chance: 1 }, both);
  };
  const qga = lines(emptySide('w'), 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O');
  assert.equal(title(qga, 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6', 'a7a6'), "Queen's Gambit Accepted, 6.a6");
  const petrov = lines(emptySide('w'), 'e4 e5 Nf3 Nf6 Nc3 Nc6');
  assert.equal(title(petrov, 'e4 e5 Nf3 Nf6 Nc3 Nc6'), "Petrov's Defense, after 3.Nc6");
  assert.equal(title(petrov, 'e4 e5 Nf3 Nf6 Nc3 Nc6', undefined, new Set(["Petrov's Defense"])), "Petrov's Defense (White), after 3.Nc6");
});
