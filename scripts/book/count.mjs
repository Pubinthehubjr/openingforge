// Step 2 of the opening book: exact move counts for every position reached in at least --min games.
//
// Pass 1 tallies every position of every game (up to --plies) in a count-min sketch: a fixed-size table of
// counters that can overcount but never undercount. Pass 2 counts the moves exactly, by rating band and
// result, from every position the sketch says may have --min games or more. Positions whose exact count
// is below --min are then dropped. Nothing is skipped, so the result equals a full count of every
// position (scripts/book/verify.mjs checks this), using a few GB of memory instead of tens.
// With --parts K, positions are counted in K shares (by hash), so the tally stays accurate and the
// tables small on very many games. --workers W (default 3) splits the shares between W processes that
// run at the same time on separate cores; each takes (its shares + 1) scans over the games.
// --in takes one folder from download.mjs, or several separated by commas (months counted together).
//
//   node scripts/book/count.mjs --in <folder>[,<folder>...] [--out <folder>] [--min 20] [--plies 40] [--parts 1] [--workers 3]
import {
  closeSync, createReadStream, createWriteStream, mkdirSync, openSync, readSync, rmSync, statSync, writeFileSync, writeSync,
} from 'node:fs';
import { fork } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGunzip, createGzip } from 'node:zlib';
import { Board } from './board.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const INS = arg('in', '.').split(',');
const OUT = arg('out', INS[0]);
const MIN = Number(arg('min', 20));
if (!(MIN >= 1 && MIN <= 255)) throw new Error('--min must be between 1 and 255');
const MAXPLY = Number(arg('plies', 40));
const t0 = Date.now();
const log = (s) => console.log(`${Math.round((Date.now() - t0) / 1000)}s ${s}`);

/** Calls fn(slot, moves, n) for each game in a games file. `moves` is reused between calls. */
export async function forEachGame(path, fn) {
  const moves = new Uint16Array(256);
  let rest = Buffer.alloc(0);
  for await (const chunk of createReadStream(path).pipe(createGunzip())) {
    const buf = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    let i = 0;
    while (i + 2 <= buf.length) {
      const n = buf[i + 1];
      if (i + 2 + n * 2 > buf.length) break;
      for (let k = 0; k < n; k++) moves[k] = buf[i + 2 + 2 * k] | (buf[i + 3 + 2 * k] << 8);
      fn(buf[i], moves, n);
      i += 2 + n * 2;
    }
    rest = buf.subarray(i);
  }
}

/**
 * Open-addressing hash table keyed by a position hash (hi, lo) and a move, with 15 counters (rating band
 * × result) per entry. Counters are kept only for entries in use, in the order they were added.
 */
const CHUNK = 1 << 20;
class Table {
  constructor(bits = 22) { this.size = 0; this.chunks = []; this.alloc(bits); }
  alloc(bits) {
    this.bits = bits; this.cap = 2 ** bits; this.mask = this.cap - 1;
    this.hi = new Uint32Array(this.cap); this.lo = new Uint32Array(this.cap);
    this.mv = new Uint16Array(this.cap); this.ref = new Uint32Array(this.cap); // entry number + 1; 0 = empty
  }
  find(hi, lo, mv) {
    let i = (Math.imul(lo ^ Math.imul(mv + 1, 0x9e3779b1), 0x85ebca6b) ^ hi) & this.mask;
    while (this.ref[i] && (this.hi[i] !== hi || this.lo[i] !== lo || this.mv[i] !== mv)) i = (i + 1) & this.mask;
    return i;
  }
  add(hi, lo, mv, c) {
    let i = this.find(hi, lo, mv);
    if (!this.ref[i]) {
      if (this.size + 1 > this.cap * 0.7) { this.grow(); i = this.find(hi, lo, mv); }
      if (this.size % CHUNK === 0) this.chunks.push(new Uint32Array(CHUNK * 15));
      this.hi[i] = hi; this.lo[i] = lo; this.mv[i] = mv; this.ref[i] = ++this.size;
    }
    const e = this.ref[i] - 1;
    this.chunks[Math.floor(e / CHUNK)][(e % CHUNK) * 15 + c]++;
  }
  grow() {
    const o = { hi: this.hi, lo: this.lo, mv: this.mv, ref: this.ref, cap: this.cap };
    this.alloc(this.bits + 1);
    for (let j = 0; j < o.cap; j++) {
      if (!o.ref[j]) continue;
      const i = this.find(o.hi[j], o.lo[j], o.mv[j]);
      this.hi[i] = o.hi[j]; this.lo[i] = o.lo[j]; this.mv[i] = o.mv[j]; this.ref[i] = o.ref[j];
    }
  }
  used(i) { return this.ref[i] !== 0; }
  count(i, c) { const e = this.ref[i] - 1; return this.chunks[Math.floor(e / CHUNK)][(e % CHUNK) * 15 + c]; }
  total(i) { let t = 0; for (let c = 0; c < 15; c++) t += this.count(i, c); return t; }
  bytes() { return this.cap * 14 + this.chunks.length * CHUNK * 60; }
}


const PARTS = Number(arg('parts', 1));
const SKETCH_BITS = Number(arg('sketch-bits', 26));
const TABLE_BITS = Number(arg('table-bits', 22));
const WORKERS = Number(arg('workers', 3));

/**
 * Count-min sketch with 4 rows of 8-bit counters that stop at 255 (only whether a position may reach
 * --min matters, and --min is at most 255), and conservative update: estimate() is
 * never below the true count. 2^bits counters per row.
 */
class Sketch {
  constructor(bits) {
    this.mask = 2 ** bits - 1;
    this.rows = [0, 1, 2, 3].map(() => new Uint8Array(2 ** bits));
  }
  idx(r, hi, lo) {
    const a = [0x9e3779b1, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f][r];
    return (Math.imul(lo ^ Math.imul(hi, a), a) ^ (hi >>> r) ^ Math.imul(lo >>> 16, a)) & this.mask;
  }
  add(hi, lo) {
    const i0 = this.idx(0, hi, lo), i1 = this.idx(1, hi, lo), i2 = this.idx(2, hi, lo), i3 = this.idx(3, hi, lo);
    const [r0, r1, r2, r3] = this.rows;
    const m = Math.min(r0[i0], r1[i1], r2[i2], r3[i3]);
    if (m === 255) return;
    // Conservative update: only raise the counters that are at the minimum.
    if (r0[i0] === m) r0[i0]++;
    if (r1[i1] === m) r1[i1]++;
    if (r2[i2] === m) r2[i2]++;
    if (r3[i3] === m) r3[i3]++;
  }
  estimate(hi, lo) {
    const [r0, r1, r2, r3] = this.rows;
    return Math.min(r0[this.idx(0, hi, lo)], r1[this.idx(1, hi, lo)], r2[this.idx(2, hi, lo)], r3[this.idx(3, hi, lo)]);
  }
}

const key = (hi, lo) => (BigInt(hi) << 32n) | BigInt(lo);

/**
 * Counts shares a to b - 1 (pipelined: b - a + 1 scans over the games). Writes each share's book entries
 * to temporary files and returns the totals plus, for each held-out game, the first ply that is not in
 * the book among these shares.
 */
async function countShares(a, b, tag) {
  const board = new Board();
  const eachGame = async (fn) => { for (const d of INS) await forEachGame(join(d, 'games.bin.gz'), fn); };
  const say = (s) => log(tag + s);

  // Held-out games (not used to build the book), to measure how many plies of a new game stay in the book.
  const holdout = [];
  for (const d of INS) await forEachGame(join(d, 'holdout.bin.gz'), (slot, moves, n) => holdout.push(moves.slice(0, Math.min(n, MAXPLY))));
  const depth = holdout.map((g) => g.length);

  // Each scan over the games counts one share of the positions exactly (using the tally made in the
  // scan before) and tallies the next share. Each share's book entries go to two files (all moves,
  // moves with >= 0.5%), sorted by hash, and are merged at the end.
  const r = { games: 0, candidates: 0, maxTableGB: 0, positions: 0, movesAll: 0, movesSlim: 0, partFiles: [] };
  let occurrences = 0;
  const scans = b - a + 1;
  const scan = async (part, sketch, next) => {
    const edges = sketch ? new Table(TABLE_BITS) : null;
    r.games = 0; occurrences = 0;
    await eachGame((slot, moves, n) => {
      r.games++;
      board.reset();
      const m = Math.min(n, MAXPLY);
      for (let p = 0; p < m; p++) {
        const [hi, lo] = board.hash();
        const q = (lo >>> 0) % PARTS;
        if (sketch && q === part) { if (sketch.estimate(hi, lo) >= MIN) edges.add(hi, lo, moves[p], slot); }
        else if (next && q === part + 1) { next.add(hi, lo); occurrences++; }
        board.play(moves[p]);
      }
      if (r.games % 20_000_000 === 0) say(`scan ${part - a + 2}/${scans}: ${r.games} games`);
    });
    return edges;
  };
  let sketch = new Sketch(SKETCH_BITS);
  await scan(a - 1, null, sketch);
  say(`scan 1/${scans} done: ${r.games} games, ${occurrences} positions tallied`);
  for (let part = a; part < b; part++) {
    const next = part + 1 < b ? new Sketch(SKETCH_BITS) : null;
    const edges = await scan(part, sketch, next);
    sketch = null;
    r.maxTableGB = Math.max(r.maxTableGB, edges.bytes() / 1e9);

    // Group the moves by position and keep positions with >= MIN games.
    const byPos = new Map();
    for (let i = 0; i < edges.cap; i++) {
      if (!edges.used(i)) continue;
      const k = key(edges.hi[i], edges.lo[i]);
      let list = byPos.get(k);
      if (!list) byPos.set(k, (list = []));
      list.push(i);
    }
    r.candidates += byPos.size;
    const kept = [];
    for (const [k, list] of byPos) {
      const total = list.reduce((t, i) => t + edges.total(i), 0);
      if (total >= MIN) kept.push([k, list, total]);
    }
    byPos.clear();
    kept.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
    const files = [join(OUT, `part-${part}-full.tmp`), join(OUT, `part-${part}-slim.tmp`)];
    const writers = files.map((f) => new ChunkWriter(f));
    const inBook = new Set();
    for (const [k, list, total] of kept) {
      // Most-played first; ties in move order, so the output is the same on every run.
      list.sort((x, y) => edges.total(y) - edges.total(x) || edges.mv[x] - edges.mv[y]);
      const slim = list.filter((i) => edges.total(i) >= total * 0.005);
      writers[0].entry(k, encode(edges, list));
      writers[1].entry(k, encode(edges, slim));
      r.movesAll += list.length; r.movesSlim += slim.length;
      inBook.add(k);
    }
    writers.forEach((w) => w.close());
    r.partFiles.push(files);
    r.positions += kept.length;

    // Held-out games: the first ply whose position belongs to this share but is not in the book.
    for (let g = 0; g < holdout.length; g++) {
      board.reset();
      for (let p = 0; p < depth[g]; p++) {
        const [hi, lo] = board.hash();
        if ((lo >>> 0) % PARTS === part && !inBook.has(key(hi, lo))) { depth[g] = p; break; }
        board.play(holdout[g][p]);
      }
    }
    say(`scan ${part - a + 2}/${scans} done: part ${part + 1}/${PARTS}: ${kept.length} positions kept, ` +
      `${edges.size} moves counted, ${(edges.bytes() / 1e9).toFixed(2)} GB table` + (next ? `, ${occurrences} positions tallied` : ''));
    sketch = next;
  }
  r.depth = depth;
  return r;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  // Split the shares between workers (separate processes, one core each), in order.
  const W = Math.max(1, Math.min(WORKERS, PARTS));
  const ranges = [];
  for (let w = 0, a = 0; w < W; w++) {
    const b = a + Math.floor(PARTS / W) + (w < PARTS % W ? 1 : 0);
    ranges.push([a, b]); a = b;
  }
  let results;
  if (W === 1) results = [await countShares(0, PARTS, '')];
  else {
    log(`${W} workers, shares ${ranges.map(([a, b]) => `${a + 1}-${b}`).join(', ')}`);
    results = await Promise.all(ranges.map(([a, b], w) => new Promise((resolve, reject) => {
      const child = fork(fileURLToPath(import.meta.url), [...process.argv.slice(2), '--worker', `${a},${b},${w + 1}`],
        { execArgv: process.execArgv });
      let got = false;
      child.on('message', (m) => { got = true; resolve(m); });
      child.on('error', reject);
      // A worker that ends without sending its result is a failure too, never a silent wait.
      child.on('exit', (code) => { if (code || !got) reject(new Error(`worker ${w + 1} ended without a result (exit ${code})`)); });
    })));
  }
  const sum = (f) => results.reduce((t, x) => t + x[f], 0);
  const games = results[0].games, positions = sum('positions'), candidates = sum('candidates');
  const movesAll = sum('movesAll'), movesSlim = sum('movesSlim');
  const maxTableGB = Math.max(...results.map((x) => x.maxTableGB));
  const partFiles = results.flatMap((x) => x.partFiles);
  const depth = results[0].depth.map((d, g) => Math.min(...results.map((x) => x.depth[g])));

  // Merge the shares into the two book files, sorted by hash.
  const sizes = [];
  for (const [which, name] of [[0, 'book-full.bin.gz'], [1, 'book.bin.gz']]) {
    sizes.push(await mergeParts(partFiles.map((f) => f[which]), positions, join(OUT, name)));
  }
  partFiles.flat().forEach((f) => rmSync(f));

  depth.sort((a, b) => a - b);
  const q = (f) => depth[Math.floor(f * (depth.length - 1))] ?? 0;
  const report = {
    months: INS.length, games, minGames: MIN, plies: MAXPLY, parts: PARTS, workers: W,
    positions,
    candidatesChecked: candidates,
    movesAll,
    movesOverHalfPercent: movesSlim,
    bookAllMovesMB: Number((sizes[0] / 1e6).toFixed(1)),
    bookMB: Number((sizes[1] / 1e6).toFixed(1)),
    holdoutDepthPlies: { p10: q(0.1), median: q(0.5), p90: q(0.9) },
    seconds: Math.round((Date.now() - t0) / 1000),
    peakMemGB: Number((process.memoryUsage().rss / 1e9).toFixed(2)),
    largestTableGB: Number(maxTableGB.toFixed(2)),
  };
  writeFileSync(join(OUT, 'count-report.json'), JSON.stringify(report, null, 2));
  log(JSON.stringify(report));
}

/** Moves of one position: count (varint), then per move: the move (2 bytes) and 15 counts (varints). */
function encode(edges, list) {
  const out = [];
  const varint = (v) => {
    while (v >= 0x80) { out.push((v & 0x7f) | 0x80); v = Math.floor(v / 128); }
    out.push(v);
  };
  varint(list.length);
  for (const i of list) {
    out.push(edges.mv[i] & 0xff, edges.mv[i] >> 8);
    for (let c = 0; c < 15; c++) varint(edges.count(i, c));
  }
  return out;
}

/** Writes a share's entries to a temporary file: hi, lo, length (u32 each), then the entry bytes. */
class ChunkWriter {
  constructor(path) { this.fd = openSync(path, 'w'); this.buf = Buffer.alloc(1 << 22); this.o = 0; }
  entry(k, bytes) {
    if (this.o + 12 + bytes.length > this.buf.length) this.flush();
    if (12 + bytes.length > this.buf.length) this.buf = Buffer.alloc(2 * (12 + bytes.length));
    this.buf.writeUInt32LE(Number(k >> 32n), this.o);
    this.buf.writeUInt32LE(Number(k & 0xffffffffn), this.o + 4);
    this.buf.writeUInt32LE(bytes.length, this.o + 8);
    for (let j = 0; j < bytes.length; j++) this.buf[this.o + 12 + j] = bytes[j];
    this.o += 12 + bytes.length;
  }
  flush() { writeSync(this.fd, this.buf, 0, this.o); this.o = 0; }
  close() { this.flush(); closeSync(this.fd); }
}

/** Reads a share's temporary file entry by entry. */
class ChunkReader {
  constructor(path) { this.fd = openSync(path, 'r'); this.buf = Buffer.alloc(0); this.o = 0; this.eof = false; this.advance(); }
  fill(need) {
    if (this.buf.length - this.o >= need || this.eof) return;
    const more = Buffer.alloc(Math.max(1 << 22, need));
    const n = readSync(this.fd, more, 0, more.length, null);
    if (n === 0) this.eof = true;
    this.buf = Buffer.concat([this.buf.subarray(this.o), more.subarray(0, n)]); this.o = 0;
  }
  advance() {
    this.fill(12);
    if (this.buf.length - this.o < 12) { this.done = true; closeSync(this.fd); return; }
    this.hi = this.buf.readUInt32LE(this.o); this.lo = this.buf.readUInt32LE(this.o + 4);
    const len = this.buf.readUInt32LE(this.o + 8);
    this.fill(12 + len);
    this.bytes = this.buf.subarray(this.o, this.o + 12 + len); // entry with its 12-byte head
    this.o += 12 + len;
  }
}

/** Book file: 'OFBOOK1\0', position count, MIN, then per position: hash (hi, lo; 4 bytes each) + moves. */
async function mergeParts(files, positions, outPath) {
  const gz = createGzip({ level: 9 });
  const done = new Promise((resolve, reject) => { const w = createWriteStream(outPath); gz.pipe(w); w.on('finish', resolve); w.on('error', reject); });
  const head = Buffer.alloc(16);
  head.write('OFBOOK1\0', 0);
  head.writeUInt32LE(positions, 8);
  head.writeUInt32LE(MIN, 12);
  let out = [head], outLen = 16, written = 0;
  const readers = files.map((f) => new ChunkReader(f));
  for (;;) {
    let best = null;
    for (const r of readers) {
      if (r.done) continue;
      if (!best || r.hi < best.hi || (r.hi === best.hi && r.lo < best.lo)) best = r;
    }
    if (!best) break;
    const e = Buffer.from(best.bytes); // hi, lo, length, moves: drop the length
    out.push(e.subarray(0, 8), e.subarray(12)); outLen += e.length - 4; written++;
    best.advance();
    if (outLen > 1 << 24) { if (!gz.write(Buffer.concat(out))) await new Promise((r) => gz.once('drain', r)); out = []; outLen = 0; }
  }
  gz.end(Buffer.concat(out));
  await done;
  if (written !== positions) throw new Error(`merged ${written} positions, expected ${positions}`);
  return statSync(outPath).size;
}

if (process.argv[1]?.endsWith('count.mjs')) {
  const w = arg('worker');
  if (w) {
    const [a, b, n] = w.split(',').map(Number);
    const result = await countShares(a, b, `[worker ${n}] `);
    // Wait until the result has really been handed over before closing the channel.
    await new Promise((resolve, reject) => process.send(result, (e) => (e ? reject(e) : resolve())));
    process.disconnect();
  } else await main();
}
