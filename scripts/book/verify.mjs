// Proves count.mjs loses nothing: counts every move in every position of a games file the slow way
// (one big map, nothing skipped), then compares with book-full.bin.gz from count.mjs.
//   node scripts/book/verify.mjs --in <folder>[,<folder>...] [--out <book folder>] [--min 20] [--plies 40]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Board } from './board.mjs';
import { forEachGame } from './count.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const INS = arg('in', '.').split(',');
const OUT = arg('out', INS[0]);
const MIN = Number(arg('min', 20));
const MAXPLY = Number(arg('plies', 40));

// Brute force.
const counts = new Map(); // "hi:lo" -> Map(move -> Uint32Array(15))
const board = new Board();
for (const d of INS) await forEachGame(join(d, 'games.bin.gz'), (slot, moves, n) => {
  board.reset();
  const m = Math.min(n, MAXPLY);
  for (let p = 0; p < m; p++) {
    const [hi, lo] = board.hash();
    const k = hi + ':' + lo;
    let pos = counts.get(k);
    if (!pos) counts.set(k, (pos = new Map()));
    let c = pos.get(moves[p]);
    if (!c) pos.set(moves[p], (c = new Uint32Array(15)));
    c[slot]++;
    board.play(moves[p]);
  }
});
const expected = new Map();
for (const [k, pos] of counts) {
  let t = 0;
  for (const c of pos.values()) for (const v of c) t += v;
  if (t >= MIN) expected.set(k, pos);
}

// Read the book.
const buf = gunzipSync(readFileSync(join(OUT, 'book-full.bin.gz')));
let o = 16;
const varint = () => {
  let v = 0, mul = 1, b;
  do { b = buf[o++]; v += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80);
  return v;
};
const book = new Map();
const nPos = buf.readUInt32LE(8);
for (let p = 0; p < nPos; p++) {
  const k = buf.readUInt32LE(o) + ':' + buf.readUInt32LE(o + 4);
  o += 8;
  const nm = varint();
  const pos = new Map();
  for (let j = 0; j < nm; j++) {
    const mv = buf.readUInt16LE(o); o += 2;
    const c = new Uint32Array(15);
    for (let s = 0; s < 15; s++) c[s] = varint();
    pos.set(mv, c);
  }
  book.set(k, pos);
}

// Compare.
let missing = 0, extra = 0, wrong = 0, checkedMoves = 0;
for (const [k, pos] of expected) {
  const b = book.get(k);
  if (!b) { missing++; continue; }
  if (b.size !== pos.size) wrong++;
  for (const [mv, c] of pos) {
    checkedMoves++;
    const d = b.get(mv);
    if (!d || d.some((v, s) => v !== c[s])) wrong++;
  }
}
for (const k of book.keys()) if (!expected.has(k)) extra++;
console.log(`brute force: ${expected.size} positions with >= ${MIN} games (of ${counts.size} seen), ${checkedMoves} moves`);
console.log(`book:        ${book.size} positions`);
console.log(`missing from book: ${missing}, extra in book: ${extra}, positions or moves with different counts: ${wrong}`);
process.exit(missing || extra || wrong ? 1 : 0);
