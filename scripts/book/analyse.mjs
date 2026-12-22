// Reports how deep an opening book goes along the main lines of popular openings: from each opening's
// defining moves, it follows the most-played move until the position drops out of the book.
//
//   node scripts/book/analyse.mjs --book <folder with book-full.bin.gz> [--json out.json]

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Chess } from 'chess.js';
import { Board, moveToUci } from './board.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const BOOK = arg('book', '.');

export const OPENINGS = {
  'Caro-Kann': 'e4 c6',
  'Caro-Kann Advance': 'e4 c6 d4 d5 e5',
  'Najdorf': 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6',
  'Italian': 'e4 e5 Nf3 Nc6 Bc4 Bc5',
  'London': 'd4 d5 Bf4',
  'French': 'e4 e6 d4 d5',
  "Queen's Gambit": 'd4 d5 c4',
};

/** Loads a book for lookups by position hash: get('hi:lo') gives [{ mv, games }], or undefined. */
export function loadBook(path) {
  const b = gunzipSync(readFileSync(path));
  const size = b.readUInt32LE(8);
  const his = new Uint32Array(size), los = new Uint32Array(size), offs = new Uint32Array(size);
  let o = 16;
  const varint = () => { let v = 0, s = 1, x; do { x = b[o++]; v += (x & 127) * s; s *= 128; } while (x & 128); return v; };
  for (let p = 0; p < size; p++) {
    his[p] = b.readUInt32LE(o); los[p] = b.readUInt32LE(o + 4); o += 8; offs[p] = o;
    const n = varint();
    for (let m = 0; m < n; m++) { o += 2; for (let c = 0; c < 15; c++) varint(); }
  }
  return {
    size,
    get(k) {
      const [hi, lo] = k.split(':').map(Number);
      let l = 0, r = size - 1;
      while (l <= r) {
        const mid = (l + r) >> 1;
        if (his[mid] < hi || (his[mid] === hi && los[mid] < lo)) l = mid + 1;
        else if (his[mid] === hi && los[mid] === lo) {
          o = offs[mid];
          const n = varint(), moves = [];
          for (let m = 0; m < n; m++) {
            const mv = b[o] | (b[o + 1] << 8); o += 2;
            let games = 0;
            for (let c = 0; c < 15; c++) games += varint();
            moves.push({ mv, games });
          }
          return moves;
        } else r = mid - 1;
      }
      return undefined;
    },
  };
}

export function mainLines(book) {
  const out = {};
  for (const [name, prefix] of Object.entries(OPENINGS)) {
    const board = new Board(); board.reset();
    const chess = new Chess();
    for (const san of prefix.split(' ')) { board.play(board.parseSan(san)); chess.move(san); }
    const startPly = prefix.split(' ').length;
    const line = [];
    let first = null;
    for (;;) {
      const moves = book.get(board.hash().join(':'));
      if (!moves) break;
      const total = moves.reduce((t, m) => t + m.games, 0);
      if (first === null) first = total;
      const best = moves.reduce((a, m) => (m.games > a.games ? m : a));
      const uci = moveToUci(best.mv);
      const san = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
      line.push(`${san} (${total})`);
      board.play(best.mv);
    }
    const endPly = startPly + line.length;
    out[name] = { gamesAtStart: first, bookEndsAfterMove: Math.ceil(endPly / 2), plies: endPly, line: chess.history().map((m, i) => (i % 2 ? m : `${i / 2 + 1}. ${m}`)).join(' ') };
  }
  return out;
}

if (process.argv[1]?.endsWith('analyse.mjs')) {
  const book = loadBook(join(BOOK, 'book-full.bin.gz'));
  console.log(`${book.size} positions`);
  const r = mainLines(book);
  for (const [name, v] of Object.entries(r)) {
    console.log(`${name.padEnd(18)} book ends after move ${v.bookEndsAfterMove} (${v.plies} plies), ${v.gamesAtStart} games at start`);
    console.log(`  ${v.line}`);
  }
  const start = new Board(); start.reset();
  const first = book.get(start.hash().join(':'));
  const all = first.reduce((t, m) => t + m.games, 0);
  console.log('First moves: ' + first.sort((a, b) => b.games - a.games).slice(0, 5)
    .map((m) => `${moveToUci(m.mv)} ${(100 * m.games / all).toFixed(1)}%`).join(', ') + ` of ${all} games`);
  if (arg('json')) writeFileSync(arg('json'), JSON.stringify(r, null, 2));
}
