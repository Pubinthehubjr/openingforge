// Checks the fast board against chess.js on real games: same moves, and positions get the same hash
// exactly when chess.js gives them the same FEN (ignoring the move counters).
//   node scripts/book/test-board.mjs [games] [plies]
import { Chess } from 'chess.js';
import { Board, encodeMove, moveToUci } from './board.mjs';
import { sanMoves, streamGames } from './pgnstream.mjs';

const GAMES = Number(process.argv[2] || 20000);
const PLIES = Number(process.argv[3] || 80);
const URL_ = 'https://database.lichess.org/standard/lichess_db_standard_rated_2026-11.pgn.zst';
const fenKey = (fen) => fen.split(' ', 4).join(' ');

const fenToHash = new Map(), hashToFen = new Map();
let games = 0, plies = 0, mismatch = 0, epPositions = 0, sanMismatch = 0;
function check(fen, b) {
  const [hi, lo] = b.hash();
  const h = hi + ':' + lo, k = fenKey(fen);
  if (k.split(' ')[3] !== '-') epPositions++;
  const a = fenToHash.get(k), c = hashToFen.get(h);
  if ((a && a !== h) || (c && c !== k)) {
    if (mismatch++ < 5) console.log('MISMATCH', k, h, a, c);
  }
  fenToHash.set(k, h); hashToFen.set(h, k);
}

// Hand-made edge cases: castling both ways, promotion with capture, en passant legal and pinned.
const cases = [
  ['e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 O-O', null],
  ['d4 d5 Nc3 Nc6 Bf4 Bf5 Qd2 Qd7 O-O-O O-O-O', null],
  ['e4 d5 e5 f5 exf6 e5', null],
  ['h4 g5 hxg5 h5 g6 h4 g7 h3 gxf8=N h2 Rxh2', null],
  ['c5', '8/2p5/8/KP5r/8/8/8/7k b - - 0 1'],
];
for (const [line, fen] of cases) {
  const c = fen ? new Chess(fen) : new Chess();
  const b = new Board();
  if (fen) {
    // Set up the board by hand for the pinned en passant case.
    b.sq.fill(0); b.phi = 0; b.plo = 0;
    const put = (p, s) => { b.sq[s] = p; b.toggle(p, s); };
    put(6, 32); put(1, 33); put(9, 50); put(12, 39); put(14, 7);
    b.kings = [32, 7]; b.black = 1; b.castle = 0; b.ep = -1;
  }
  for (const san of line.split(' ')) {
    const m = c.move(san);
    b.play(encodeMove(m.from === undefined ? 0 : (m.from.charCodeAt(1) - 49) * 8 + m.from.charCodeAt(0) - 97, (m.to.charCodeAt(1) - 49) * 8 + m.to.charCodeAt(0) - 97, m.promotion));
    check(c.fen(), b);
  }
}
const pinned = fenToHash.size;

for await (const { moveText } of streamGames(URL_)) {
  const c = new Chess(), b = new Board();
  check(c.fen(), b);
  for (const san of sanMoves(moveText, PLIES)) {
    let m;
    try { m = c.move(san); } catch { break; }
    const code = encodeMove((m.from.charCodeAt(1) - 49) * 8 + m.from.charCodeAt(0) - 97, (m.to.charCodeAt(1) - 49) * 8 + m.to.charCodeAt(0) - 97, m.promotion);
    if (moveToUci(code) !== m.from + m.to + (m.promotion || '')) mismatch++;
    const parsed = b.parseSan(san);
    if (parsed !== code) {
      sanMismatch++;
      if (sanMismatch < 5) console.log('SAN MISMATCH', san, moveToUci(code), parsed < 0 ? parsed : moveToUci(parsed), c.fen());
    }
    b.play(code);
    check(c.fen(), b);
    plies++;
  }
  if (++games >= GAMES) break;
}
console.log(`games=${games} plies=${plies} distinctPositions=${fenToHash.size} (edge cases ${pinned}) ` +
  `positionsWithEnPassant=${epPositions} mismatches=${mismatch} sanMismatches=${sanMismatch}`);
process.exit(mismatch || sanMismatch ? 1 : 0);
