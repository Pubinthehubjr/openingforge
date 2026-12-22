// Step 3 of the opening book: the book the app ships with, made from count.mjs's book-full.bin.gz.
//
// Per move it keeps 6 numbers: White wins, draws and Black wins over all games, then the same over games
// whose players average 2000 or more (the "strong players" toggle). A position is kept if at least --min
// games reached it and it can be reached from the start through kept moves. A move is kept if it was
// played in at least 0.5% of the position's games, overall or among strong players. With --target MB,
// the smallest --min whose gzipped book fits in that size is found by binary search.
//
// The file is laid out so the app can look a position up without unpacking it (all little-endian):
//   header, 32 bytes: 'OFAPP1\0\0', version u32, positions N u32, min games u32, source games u32,
//                     months u32, data section length u32 (so a cut-short file is noticed)
//   bucket index:     65537 × u32: positions whose fingerprint starts with 16-bit prefix b are
//                     entries [index[b], index[b + 1])
//   keys:             N × u32: the next 32 bits of each 48-bit fingerprint, sorted
//   offsets:          N × u32: where each position's moves start in the data section
//   data:             per position: move count (varint), then per move, most played first: the move (u16,
//                     see board.mjs encodeMove) and 6 varints: all W, D, L, strong W, D, L.
// The 48-bit fingerprint is the top 48 bits of board.mjs's 64-bit position hash: hi, then the top half of lo.
//
// Next to the book it writes book.json, which the app reads first (file name, size in bytes, contents).
//
//   node scripts/book/appbook.mjs --book <folder with book-full.bin.gz> [--out <file>] [--min N | --target MB]
//                                 [--games <games folder>[,...]]   (also measures held-out game depth)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { constants, brotliCompressSync, gunzipSync, gzipSync } from 'node:zlib';
import { mainLines } from './analyse.mjs';
import { Board, moveToUci } from './board.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const BOOK = arg('book', '.');
const OUT = arg('out', join(BOOK, 'app', 'book.ofb'));
const CUT = 0.005;
const HEAD = 32, BUCKETS = 65536;
const t0 = Date.now();
const log = (s) => console.log(`${Math.round((Date.now() - t0) / 1000)}s ${s}`);

// ---------- Reading the full book ----------
const src = gunzipSync(readFileSync(join(BOOK, 'book-full.bin.gz')));
if (src.toString('latin1', 0, 8) !== 'OFBOOK1\0') throw new Error('not a book-full.bin.gz from count.mjs');
const N = src.readUInt32LE(8);
const his = new Uint32Array(N), los = new Uint32Array(N), offs = new Uint32Array(N);
const totals = new Float64Array(N), strongs = new Float64Array(N);
let o = 16;
const vr = () => { let v = 0, s = 1, x; do { x = src[o++]; v += (x & 127) * s; s *= 128; } while (x & 128); return v; };
for (let p = 0; p < N; p++) {
  his[p] = src.readUInt32LE(o); los[p] = src.readUInt32LE(o + 4); o += 8; offs[p] = o;
  const n = vr();
  for (let m = 0; m < n; m++) {
    o += 2;
    for (let c = 0; c < 15; c++) { const v = vr(); totals[p] += v; if (c >= 9) strongs[p] += v; }
  }
}
const report0 = JSON.parse(readFileSync(join(BOOK, 'count-report.json'), 'utf8'));
log(`${N} positions read`);

/** Moves of position p, most played first: { mv, n: [W, D, L, strong W, D, L], games, strong }. */
function movesOf(p) {
  o = offs[p];
  const n = vr(), list = [];
  for (let m = 0; m < n; m++) {
    const mv = src[o] | (src[o + 1] << 8); o += 2;
    const c = new Array(15);
    for (let k = 0; k < 15; k++) c[k] = vr();
    const all = [0, 1, 2].map((r) => c[r] + c[3 + r] + c[6 + r] + c[9 + r] + c[12 + r]);
    const strong = [0, 1, 2].map((r) => c[9 + r] + c[12 + r]);
    list.push({ mv, n: [...all, ...strong], games: all[0] + all[1] + all[2], strong: strong[0] + strong[1] + strong[2] });
  }
  return list;
}
const keptMoves = (p) => movesOf(p).filter((m) => m.games >= CUT * totals[p] || (strongs[p] > 0 && m.strong >= CUT * strongs[p]));

const find = (hi, lo) => {
  let l = 0, r = N - 1;
  while (l <= r) {
    const m = (l + r) >>> 1;
    if (his[m] < hi || (his[m] === hi && los[m] < lo)) l = m + 1;
    else if (his[m] === hi && los[m] === lo) return m; else r = m - 1;
  }
  return -1;
};

// Two positions whose 48-bit fingerprints are equal can't both be stored: keep the more played one.
// The full book is sorted by hash, so such pairs are neighbours.
const fp = (p) => [his[p], los[p] >>> 16];
const dropped = new Uint8Array(N);
let clashes = 0;
for (let p = 1; p < N; p++) {
  if (his[p] === his[p - 1] && los[p] >>> 16 === los[p - 1] >>> 16) {
    clashes++;
    dropped[totals[p] > totals[p - 1] ? p - 1 : p] = 1;
  }
}
log(`${clashes} fingerprint clashes`);

// ---------- Choosing the positions ----------
const ST = 80;
const save = (bd, buf, i) => {
  const at = i * ST;
  buf.set(bd.sq, at); buf[at + 64] = bd.black; buf[at + 65] = bd.castle; buf.writeInt8(bd.ep, at + 66);
  buf[at + 67] = bd.kings[0]; buf[at + 68] = bd.kings[1];
  buf.writeUInt32LE(bd.phi >>> 0, at + 72); buf.writeUInt32LE(bd.plo >>> 0, at + 76);
};
const load = (bd, buf, i) => {
  const at = i * ST;
  for (let s = 0; s < 64; s++) bd.sq[s] = buf.readInt8(at + s);
  bd.black = buf[at + 64]; bd.castle = buf[at + 65]; bd.ep = buf.readInt8(at + 66);
  bd.kings = [buf[at + 67], buf[at + 68]];
  bd.phi = buf.readUInt32LE(at + 72) | 0; bd.plo = buf.readUInt32LE(at + 76) | 0;
};

/** Positions with at least T games reachable from the start through kept moves (breadth first). */
function select(T) {
  const keep = new Uint8Array(N), bd = new Board();
  bd.reset();
  const s0 = find(...bd.hash());
  if (s0 < 0 || totals[s0] < T) return { keep, kept: 0 };
  let front = Buffer.alloc(ST), fIdx = [s0], fn = 1, kept = 1;
  save(bd, front, 0); keep[s0] = 1;
  while (fn) {
    let next = Buffer.alloc(ST * Math.max(1024, fn * 2)), nIdx = [], nn = 0;
    for (let i = 0; i < fn; i++) {
      for (const m of keptMoves(fIdx[i])) {
        load(bd, front, i); bd.play(m.mv);
        const j = find(...bd.hash());
        if (j < 0 || keep[j] || dropped[j] || totals[j] < T) continue;
        keep[j] = 1; kept++;
        if ((nn + 1) * ST > next.length) { const g = Buffer.alloc(next.length * 2); next.copy(g); next = g; }
        save(bd, next, nn); nIdx.push(j); nn++;
      }
    }
    front = next; fIdx = nIdx; fn = nn;
  }
  return { keep, kept };
}

// ---------- Writing the app book ----------
function encode(keep, kept, T) {
  const index = new Uint32Array(BUCKETS + 1), keys = new Uint32Array(kept), at = new Uint32Array(kept);
  let data = Buffer.alloc(1 << 24), w = 0, moves = 0, k = 0;
  const put = (x) => { data[w++] = x; };
  const varint = (v) => { while (v >= 0x80) { put((v & 0x7f) | 0x80); v = Math.floor(v / 128); } put(v); };
  for (let p = 0; p < N; p++) {
    if (!keep[p]) continue;
    if (w > data.length - 65536) { const g = Buffer.alloc(data.length * 2); data.copy(g, 0, 0, w); data = g; }
    const [h, l16] = fp(p);
    index[(h >>> 16) + 1]++;
    keys[k] = (((h & 0xffff) << 16) | l16) >>> 0;
    at[k++] = w;
    const list = keptMoves(p);
    varint(list.length); moves += list.length;
    for (const m of list) { put(m.mv & 0xff); put(m.mv >> 8); for (const v of m.n) varint(v); }
  }
  for (let b = 0; b < BUCKETS; b++) index[b + 1] += index[b];
  const head = Buffer.alloc(HEAD);
  head.write('OFAPP1\0\0', 0, 'latin1');
  [1, kept, T, Math.min(report0.games, 2 ** 32 - 1), report0.months ?? 1, w].forEach((v, i) => head.writeUInt32LE(v, 8 + 4 * i));
  const file = Buffer.concat([head, Buffer.from(index.buffer), Buffer.from(keys.buffer), Buffer.from(at.buffer), data.subarray(0, w)]);
  return { file, moves };
}

function build(T) {
  const { keep, kept } = select(T);
  const { file, moves } = encode(keep, kept, T);
  const gz = gzipSync(file, { level: 9 }).length;
  log(`min ${T}: ${kept} positions, ${moves} moves, ${(file.length / 1e6).toFixed(1)} MB on the phone, ${(gz / 1e6).toFixed(1)} MB gzipped`);
  return { T, keep, kept, file, moves, gz };
}

let best;
if (arg('target')) {
  const limit = Number(arg('target')) * 1e6;
  let lo = Number(report0.minGames), hi = 4000;
  const first = build(lo);
  if (first.gz <= limit) best = first;
  else {
    while (hi - lo > 1) {
      const mid = Math.round(Math.sqrt(lo * hi)) === lo ? lo + 1 : Math.round(Math.sqrt(lo * hi));
      const r = build(mid);
      if (r.gz <= limit) { hi = mid; best = r; } else lo = mid;
    }
    if (!best || best.T !== hi) best = build(hi);
  }
} else best = build(Number(arg('min', report0.minGames)));

// ---------- Reading it back the way the app will, and checking every position ----------
/** Opens an app book: lookup(hi, lo) gives [{ mv, n: [6 numbers] }], or undefined if not in the book. */
export function openAppBook(buf) {
  if (buf.toString('latin1', 0, 8) !== 'OFAPP1\0\0') throw new Error('not an app book');
  const n = buf.readUInt32LE(12);
  const indexAt = HEAD, keysAt = indexAt + 4 * (BUCKETS + 1), offsAt = keysAt + 4 * n, dataAt = offsAt + 4 * n;
  return {
    positions: n, minGames: buf.readUInt32LE(16), games: buf.readUInt32LE(20), months: buf.readUInt32LE(24),
    lookup(hi, lo) {
      const b = hi >>> 16, key = (((hi & 0xffff) << 16) | (lo >>> 16)) >>> 0;
      let l = buf.readUInt32LE(indexAt + 4 * b), r = buf.readUInt32LE(indexAt + 4 * (b + 1)) - 1;
      while (l <= r) {
        const m = (l + r) >>> 1, km = buf.readUInt32LE(keysAt + 4 * m);
        if (km < key) l = m + 1; else if (km > key) r = m - 1;
        else {
          let q = dataAt + buf.readUInt32LE(offsAt + 4 * m);
          const v = () => { let x = 0, s = 1, c; do { c = buf[q++]; x += (c & 127) * s; s *= 128; } while (c & 128); return x; };
          const count = v(), list = [];
          for (let i = 0; i < count; i++) {
            const mv = buf[q] | (buf[q + 1] << 8); q += 2;
            list.push({ mv, n: [v(), v(), v(), v(), v(), v()] });
          }
          return list;
        }
      }
      return undefined;
    },
  };
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, best.file);
const app = openAppBook(readFileSync(OUT));
let bad = 0, checked = 0;
for (let p = 0; p < N; p++) {
  const got = app.lookup(his[p], los[p]);
  if (!best.keep[p]) {
    // Not in the app book: a lookup must miss, unless a kept position shares its fingerprint.
    if (got && !dropped[p]) bad++;
    continue;
  }
  checked++;
  const want = keptMoves(p);
  if (!got || got.length !== want.length || got.some((g, i) => g.mv !== want[i].mv || g.n.some((x, j) => x !== want[i].n[j]))) bad++;
}
if (bad) throw new Error(`${bad} positions read back wrong`);
log(`read back: all ${checked} positions match the full book, and no position outside it is found`);

// ---------- Report ----------
const book = {
  get(k) {
    const [hi, lo] = k.split(':').map(Number);
    const list = app.lookup(hi, lo);
    return list?.map((m) => ({ mv: m.mv, games: m.n[0] + m.n[1] + m.n[2] }));
  },
};
const lines = Object.fromEntries(Object.entries(mainLines(book)).map(([name, v]) => [name, v.bookEndsAfterMove]));
const start = new Board(); start.reset();
const first = app.lookup(...start.hash()).map((m) => ({ uci: moveToUci(m.mv), games: m.n[0] + m.n[1] + m.n[2], strong: m.n[3] + m.n[4] + m.n[5] }));
const all = first.reduce((t, m) => t + m.games, 0), strongAll = first.reduce((t, m) => t + m.strong, 0);
let holdout;
if (arg('games')) {
  const depth = [], bd = new Board();
  for (const d of arg('games').split(',')) {
    // Games file from download.mjs: [slot u8][n u8][n × u16 move] per game.
    const g = gunzipSync(readFileSync(join(d, 'holdout.bin.gz')));
    for (let i = 0; i + 2 <= g.length; i += 2 + 2 * g[i + 1]) {
      const n = Math.min(g[i + 1], 40);
      bd.reset(); let p = 0;
      for (; p < n; p++) { if (!app.lookup(...bd.hash())) break; bd.play(g[i + 2 + 2 * p] | (g[i + 3 + 2 * p] << 8)); }
      depth.push(p);
    }
  }
  depth.sort((a, b) => a - b);
  const q = (f) => depth[Math.floor(f * (depth.length - 1))];
  holdout = { p10: q(0.1), median: q(0.5), p90: q(0.9) };
}
const report = {
  minGames: best.T, positions: best.kept, moves: best.moves, fingerprintClashes: clashes,
  sourceGames: report0.games, sourceMonths: report0.months ?? 1,
  phoneMB: +(best.file.length / 1e6).toFixed(1),
  gzipMB: +(best.gz / 1e6).toFixed(1),
  brotliMB: +(brotliCompressSync(best.file, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_LGWIN]: 24 } }).length / 1e6).toFixed(1),
  mainLinesEndAfterMove: lines,
  firstMoves: first.slice(0, 5).map((m) => `${m.uci} ${(100 * m.games / all).toFixed(1)}% (strong ${(100 * m.strong / strongAll).toFixed(1)}%)`),
  holdoutDepthPlies: holdout,
  seconds: Math.round((Date.now() - t0) / 1000),
};
writeFileSync(join(dirname(OUT), 'appbook-report.json'), JSON.stringify(report, null, 2));
// What the app reads before downloading: which file, how big, and what is in it.
const manifest = {
  format: 'OFAPP1', version: 1, file: basename(OUT), bytes: best.file.length, positions: best.kept,
  minGames: best.T, sourceGames: report0.games, months: report0.months ?? 1, built: new Date().toISOString().slice(0, 10),
};
writeFileSync(join(dirname(OUT), 'book.json'), JSON.stringify(manifest, null, 2));
log(JSON.stringify(report));
