/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Chess } from 'chess.js';
import { AppBook, BookError, BookMove, ByteSource } from '../src/book/appBook';
import { fenHash, moveToUci } from '../src/book/hash';
import { bookBaseUrl, isDifferentBook, parseManifest } from '../src/book/source';
// The board the book is built with. The app's fingerprints must match it exactly.
import { Board, encodeMove, squareIndex } from '../scripts/book/board.mjs';

/** A small real book made by scripts/book/appbook.mjs from 300,000 Lichess games (CC0), min 60 games. */
const SAMPLE = gunzipSync(readFileSync(join(__dirname, 'fixtures', 'book-sample.ofb.gz')));

const sourceOf = (buf: Uint8Array): ByteSource => ({
  size: buf.length,
  read: (offset, length) => buf.subarray(offset, Math.min(buf.length, offset + length)),
});

/** Deterministic pseudo-random numbers, so the test plays the same games every run. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('fingerprints match the book builder on thousands of positions', () => {
  const rand = rng(42);
  let positions = 0, withEp = 0;
  for (let g = 0; g < 150; g++) {
    const chess = new Chess();
    const board = new Board();
    board.reset();
    for (let ply = 0; ply < 80 && !chess.isGameOver(); ply++) {
      const fen = chess.fen();
      assert.deepEqual(fenHash(fen), board.hash(), `position ${fen}`);
      positions++;
      if (fen.split(' ')[3] !== '-') withEp++;
      // Prefer pawn moves early so en passant and promotions come up often.
      const moves = chess.moves({ verbose: true });
      const pawns = moves.filter((m) => m.piece === 'p');
      const pick = pawns.length && rand() < 0.5 ? pawns : moves;
      const m = pick[Math.floor(rand() * pick.length)];
      chess.move(m);
      board.play(encodeMove(squareIndex(m.from), squareIndex(m.to), m.promotion));
    }
  }
  assert.ok(positions > 8000, `only ${positions} positions`);
  assert.ok(withEp > 40, `only ${withEp} positions with an en passant square`);
});

test('an en passant square that cannot be used does not change the fingerprint', () => {
  // After 1. e4 there is no black pawn next to e4, so "e3" makes no difference.
  const base = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq';
  assert.deepEqual(fenHash(`${base} e3 0 1`), fenHash(`${base} - 0 1`));
  // With a black pawn on d4 the capture is legal, so it does.
  const live = 'rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq';
  assert.notDeepEqual(fenHash(`${live} e3 0 1`), fenHash(`${live} - 0 1`));
  // Move counters never matter.
  assert.deepEqual(fenHash(`${base} - 0 1`), fenHash(`${base} - 7 30`));
});

test('moves are written in UCI notation', () => {
  assert.equal(moveToUci(encodeMove(squareIndex('e2'), squareIndex('e4'))), 'e2e4');
  assert.equal(moveToUci(encodeMove(squareIndex('a7'), squareIndex('a8'), 'q')), 'a7a8q');
  assert.equal(moveToUci(encodeMove(squareIndex('e1'), squareIndex('g1'))), 'e1g1');
});

/** Every entry of a book, read front to back without the index (a check on the reader's lookups). */
function allEntries(buf: Uint8Array) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const n = dv.getUint32(12, true);
  const keysAt = 32 + 4 * 65537, offsAt = keysAt + 4 * n, dataAt = offsAt + 4 * n;
  const out: { hi: number; lo: number; moves: BookMove[] }[] = [];
  for (let b = 0; b < 65536; b++) {
    for (let e = dv.getUint32(32 + 4 * b, true); e < dv.getUint32(36 + 4 * b, true); e++) {
      const key = dv.getUint32(keysAt + 4 * e, true);
      let q = dataAt + dv.getUint32(offsAt + 4 * e, true);
      const v = () => { let x = 0, s = 1, c; do { c = buf[q++]; x += (c & 127) * s; s *= 128; } while (c & 128); return x; };
      const moves: BookMove[] = [];
      for (let k = v(); k > 0; k--) {
        const mv = buf[q] | (buf[q + 1] << 8);
        q += 2;
        const [w, d, l, sw, sd, sl] = [v(), v(), v(), v(), v(), v()];
        moves.push({
          uci: moveToUci(mv),
          all: { white: w, draws: d, black: l, games: w + d + l },
          strong: { white: sw, draws: sd, black: sl, games: sw + sd + sl },
        });
      }
      out.push({ hi: ((b << 16) | (key >>> 16)) >>> 0, lo: ((key & 0xffff) << 16) >>> 0, moves });
    }
  }
  return out;
}

test('the book reader finds every position in the sample book', () => {
  const book = new AppBook(sourceOf(SAMPLE));
  assert.equal(book.info.version, 1);
  assert.equal(book.info.minGames, 60);
  assert.equal(book.info.sourceGames, 300000);
  const entries = allEntries(SAMPLE);
  assert.equal(entries.length, book.info.positions);
  for (const e of entries) assert.deepEqual(book.movesFromHash(e.hi, e.lo), e.moves);
});

test('the start position and main lines are in the book, most played move first', () => {
  const book = new AppBook(sourceOf(SAMPLE));
  const start = book.movesFromFen(new Chess().fen());
  assert.ok(start);
  assert.equal(start[0].uci, 'e2e4');
  assert.equal(start[1].uci, 'd2d4');
  const games = start.reduce((t, m) => t + m.all.games, 0);
  assert.ok(games > 250000 && games <= 300000, `${games} games from the start`);
  for (const m of start) {
    assert.ok(m.strong.games <= m.all.games);
    assert.equal(m.all.games, m.all.white + m.all.draws + m.all.black);
  }
  // Follow the most played move a few times: each position after it is in the book too.
  const chess = new Chess();
  for (let i = 0; i < 6; i++) {
    const moves = book.movesFromFen(chess.fen());
    assert.ok(moves, `missing after ${chess.history().join(' ')}`);
    const u = moves[0].uci;
    chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  }
});

test('positions outside the book are not found', () => {
  const book = new AppBook(sourceOf(SAMPLE));
  // A legal but silly position: both sides walk their rooks' pawns.
  const chess = new Chess();
  for (const m of ['h4', 'a5', 'h5', 'a4', 'Rh4', 'Ra5', 'Rb4', 'Rb5']) chess.move(m);
  assert.equal(book.movesFromFen(chess.fen()), undefined);
  const rand = rng(7);
  let found = 0;
  for (let i = 0; i < 20000; i++) if (book.movesFromHash((rand() * 2 ** 32) >>> 0, (rand() * 2 ** 32) >>> 0)) found++;
  assert.equal(found, 0);
});

test('files that are not a complete book are refused', () => {
  assert.throws(() => new AppBook(sourceOf(new Uint8Array(100))), BookError);
  assert.throws(() => new AppBook(sourceOf(new Uint8Array(400000))), BookError);
  assert.throws(() => new AppBook(sourceOf(SAMPLE.subarray(0, 300000))), BookError);
  assert.throws(() => new AppBook(sourceOf(SAMPLE.subarray(0, SAMPLE.length - 1))), BookError);
  const newer = Uint8Array.from(SAMPLE);
  newer[8] = 2;
  assert.throws(() => new AppBook(sourceOf(newer)), /newer version/);
});

test('the book comes from the published release unless the dev server is asked to serve it', () => {
  assert.equal(bookBaseUrl(false, '192.168.1.20:8081'), 'https://github.com/Pubinthehubjr/openingforge/releases/download/book/');
  assert.equal(bookBaseUrl(false, undefined), 'https://github.com/Pubinthehubjr/openingforge/releases/download/book/');
  assert.equal(bookBaseUrl(true, '192.168.1.20:8081'), 'http://192.168.1.20:8090/');
  assert.equal(bookBaseUrl(true, 'localhost:8081'), 'http://localhost:8090/');
  // A tunnel address cannot reach the computer's book server: fall back to the release.
  assert.equal(bookBaseUrl(true, 'abc-anonymous-8081.exp.direct', 'https://example.org/b/'), 'https://example.org/b/');
  assert.equal(bookBaseUrl(false, undefined, ''), null);
});

test('book descriptions are checked before downloading', () => {
  const ok = { format: 'OFAPP1', version: 1, file: 'book.ofb', bytes: 619472, positions: 4291, minGames: 60, sourceGames: 300000, months: 1, built: '2026-12-22' };
  assert.deepEqual(parseManifest(ok), ok);
  assert.throws(() => parseManifest(null));
  assert.throws(() => parseManifest({ ...ok, format: 'X' }));
  assert.throws(() => parseManifest({ ...ok, version: 2 }), /newer version/);
  assert.throws(() => parseManifest({ ...ok, file: '../secret' }));
  assert.throws(() => parseManifest({ ...ok, bytes: 0 }));
});

test('a published book counts as new when it describes a different book', () => {
  const have = { positions: 2269347, minGames: 98, sourceGames: 234521685, months: 4 };
  const published = parseManifest({ format: 'OFAPP1', version: 1, file: 'book-2026-11.ofb', bytes: 194334945, ...have });
  assert.equal(isDifferentBook(have, published), false);
  assert.equal(isDifferentBook(have, { ...published, sourceGames: 350000000, months: 6, positions: 2300000, minGames: 150 }), true);
  assert.equal(isDifferentBook(have, { ...published, minGames: 120 }), true);
});
