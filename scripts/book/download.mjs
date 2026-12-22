// Step 1 of the opening book: stream a Lichess monthly file and keep a compact copy of the games we use.
// The download itself is never saved. Each kept game is stored as
//   [slot: 1 byte][n: 1 byte][n moves: 2 bytes each, little-endian, see board.mjs encodeMove]
// in games.bin.gz, about 60-80 bytes a game. One game in 1000 goes to holdout.bin.gz instead, to measure the
// finished book against games it has not seen.
//
//   node scripts/book/download.mjs --month 2026-11 --out <folder> [--games N] [--plies 40]
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGzip } from 'node:zlib';
import { Board } from './board.mjs';
import { sanMoves, slotOf, streamGames } from './pgnstream.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const MONTH = arg('month', '2026-11');
const OUT = arg('out', '.');
const LIMIT = Number(arg('games', Infinity));
const PLIES = Math.min(255, Number(arg('plies', 40)));
const URL_ = `https://database.lichess.org/standard/lichess_db_standard_rated_${MONTH}.pgn.zst`;
mkdirSync(OUT, { recursive: true });

class Writer {
  constructor(path) {
    this.gz = createGzip({ level: 3 });
    this.gz.pipe(createWriteStream(path));
    this.buf = Buffer.alloc(1 << 20);
    this.len = 0;
  }
  async add(slot, moves) {
    if (this.len + 2 + moves.length * 2 > this.buf.length) await this.flush();
    this.buf[this.len++] = slot;
    this.buf[this.len++] = moves.length;
    for (const m of moves) { this.buf.writeUInt16LE(m, this.len); this.len += 2; }
  }
  async flush() {
    const chunk = Buffer.from(this.buf.subarray(0, this.len));
    this.len = 0;
    if (!this.gz.write(chunk)) await new Promise((r) => this.gz.once('drain', r));
  }
  async close() {
    await this.flush();
    await new Promise((r) => this.gz.end(r));
  }
}

const stats = { bytes: 0 };
let read = 0, kept = 0, held = 0, unreadable = 0, plies = 0;
const t0 = Date.now();
const games = new Writer(join(OUT, 'games.bin.gz'));
const holdout = new Writer(join(OUT, 'holdout.bin.gz'));
const board = new Board();

function progress(label = '') {
  const s = (Date.now() - t0) / 1000;
  console.log(`${label}${Math.round(s)}s read=${read} kept=${kept} holdout=${held} unreadable=${unreadable} ` +
    `rate=${Math.round(read / s)}/s downloadedGB=${(stats.bytes / 1e9).toFixed(2)} ` +
    `memGB=${(process.memoryUsage().rss / 1e9).toFixed(2)}`);
}
const timer = setInterval(progress, 30000);
console.log(`Downloading ${URL_}, keeping ${PLIES} plies per game`);

for await (const { headers, moveText } of streamGames(URL_, stats)) {
  read++;
  const slot = slotOf(headers);
  if (slot < 0) continue;
  board.reset();
  const moves = [];
  for (const san of sanMoves(moveText, PLIES)) {
    const code = board.parseSan(san);
    if (code < 0) { unreadable++; break; }
    moves.push(code);
    board.play(code);
  }
  if (moves.length === 0) continue;
  plies += moves.length;
  if ((kept + held) % 1000 === 999) { await holdout.add(slot, moves); held++; }
  else { await games.add(slot, moves); kept++; }
  if (kept + held >= LIMIT) break;
}
clearInterval(timer);
await games.close();
await holdout.close();
progress('DONE ');
writeFileSync(join(OUT, 'download-report.json'), JSON.stringify({
  month: MONTH, plies: PLIES, read, kept, holdout: held, unreadable,
  averagePlies: Number((plies / Math.max(1, kept + held)).toFixed(1)),
  downloadedGB: Number((stats.bytes / 1e9).toFixed(2)),
  seconds: Math.round((Date.now() - t0) / 1000),
}, null, 2));
