/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Chess } from 'chess.js';
import { AppBook, BookMove } from '../src/book/appBook';
import { PathStep, bookView, formatGames, formatOneIn, reachChance } from '../src/book/bookView';

const buf = gunzipSync(readFileSync(join(__dirname, 'fixtures', 'book-sample.ofb.gz')));
const book = new AppBook({ size: buf.length, read: (o, n) => buf.subarray(o, Math.min(buf.length, o + n)) });
const lookup = (fen: string) => book.movesFromFen(fen);

/** The path through the positions of a line given in SAN, from the start. */
function pathOf(...sans: string[]): PathStep[] {
  const chess = new Chess();
  const path: PathStep[] = [];
  for (const san of sans) {
    const fen = chess.fen();
    const m = chess.move(san);
    path.push({ fen, uci: m.from + m.to + (m.promotion ?? '') });
  }
  path.push({ fen: chess.fen() });
  return path;
}

test('rows are the book moves, most played first, with shares and results that add up', () => {
  for (const pool of ['all', 'strong'] as const) {
    const v = bookView(lookup, pathOf(), 'w', pool)!;
    assert.ok(v.rows.length >= 4);
    assert.equal(v.rows[0].san, 'e4');
    for (let i = 1; i < v.rows.length; i++) assert.ok(v.rows[i - 1].games >= v.rows[i].games);
    assert.equal(v.rows.reduce((t, r) => t + r.games, 0), v.games);
    assert.ok(Math.abs(v.rows.reduce((t, r) => t + r.share, 0) - 1) < 1e-9);
    for (const r of v.rows) assert.ok(Math.abs(r.white + r.draws + r.black - 1) < 1e-9);
    // Your own moves get no "you'll meet" figure.
    assert.ok(v.rows.every((r) => r.oneIn === null));
  }
});

test("the opponent's replies say how often you'd meet them", () => {
  // White repertoire after 1. e4: Black to move, and every game with this repertoire reaches here.
  const v = bookView(lookup, pathOf('e4'), 'w', 'all')!;
  for (const r of v.rows) assert.equal(r.oneIn, Math.max(1, Math.round(1 / r.share)));
  // After 1. e4 c5 2. Nf3: only Black's c5 counts on the way, then Black's reply here.
  const path = pathOf('e4', 'c5', 'Nf3');
  const firstMoves = lookup(pathOf('e4')[1].fen)!;
  const total = firstMoves.reduce((t, m) => t + m.all.games, 0);
  const c5 = firstMoves.find((m) => m.uci === 'c7c5')!.all.games;
  assert.ok(Math.abs(reachChance(lookup, path, 'w', 'all')! - c5 / total) < 1e-12);
  const v2 = bookView(lookup, path, 'w', 'all')!;
  assert.equal(v2.rows[0].oneIn, Math.round(1 / ((c5 / total) * v2.rows[0].share)));
  // For a Black repertoire, White's 1. e4 is the opponent's choice.
  const e4Share = bookView(lookup, pathOf(), 'b', 'all')!.rows[0].share;
  assert.ok(Math.abs(reachChance(lookup, pathOf('e4', 'c5'), 'b', 'all')! - e4Share) < 1e-12);
});

test('positions outside the book give no view, and no reach chance past them', () => {
  const odd = pathOf('a4', 'h5', 'Ra3', 'Rh6', 'Rg3', 'Rg6');
  assert.equal(bookView(lookup, odd, 'w', 'all'), null);
  assert.equal(reachChance(lookup, odd, 'w', 'all'), null);
});

test('moves no strong player chose are left out of the 2000+ rows', () => {
  const fake: BookMove[] = [
    { uci: 'e2e4', all: { white: 5, draws: 1, black: 4, games: 10 }, strong: { white: 1, draws: 0, black: 1, games: 2 } },
    { uci: 'g2g4', all: { white: 1, draws: 0, black: 2, games: 3 }, strong: { white: 0, draws: 0, black: 0, games: 0 } },
  ];
  const v = bookView(() => fake, pathOf(), 'w', 'strong')!;
  assert.deepEqual(v.rows.map((r) => r.san), ['e4']);
  assert.equal(bookView(() => fake, pathOf(), 'w', 'all')!.rows.length, 2);
});

test('numbers are shown short', () => {
  assert.equal(formatOneIn(3), '1 in 3');
  assert.equal(formatOneIn(1234), '1 in 1,234');
  assert.equal(formatOneIn(15_400), '1 in 15K');
  assert.equal(formatOneIn(2_000_000), '1 in 1M+');
  assert.equal(formatGames(812), '812');
  assert.equal(formatGames(1500), '1.5K');
  assert.equal(formatGames(15_400), '15K');
  assert.equal(formatGames(3_400_000), '3.4M');
  assert.equal(formatGames(2_000_000), '2M');
});
