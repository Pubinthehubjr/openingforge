/**
 * Position fingerprints for the opening book: a 64-bit Zobrist hash of a FEN, as two 32-bit halves.
 *
 * This must give exactly the same numbers as scripts/book/board.mjs, which the book is built with
 * (tests/book.test.ts checks this on thousands of real positions). The hash covers the pieces, the side
 * to move, the castling rights, and the en passant square only when an en passant capture is legal.
 * Move counters are ignored, so transpositions share one entry.
 */

// Deterministic random numbers (splitmix64) with the same seed and order as board.mjs.
const MASK = (1n << 64n) - 1n;
let seed = 0x0f0e1d2c3b4a5968n;
function rnd64(): [number, number] {
  seed = (seed + 0x9e3779b97f4a7c15n) & MASK;
  let z = seed;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK;
  z ^= z >> 31n;
  return [Number(z >> 32n), Number(z & 0xffffffffn)];
}
function table(n: number): [Uint32Array, Uint32Array] {
  const hi = new Uint32Array(n), lo = new Uint32Array(n);
  for (let i = 0; i < n; i++) [hi[i], lo[i]] = rnd64();
  return [hi, lo];
}
const [Z_PIECE_HI, Z_PIECE_LO] = table(16 * 64);
const [[Z_SIDE_HI], [Z_SIDE_LO]] = table(1);
const [Z_CASTLE_HI, Z_CASTLE_LO] = table(16);
const [Z_EP_HI, Z_EP_LO] = table(8);

// Pieces: 1..6 = white P N B R Q K, 9..14 = black. Squares: 0 = a1 ... 63 = h8.
const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6, BLACK = 8;
const PIECE: Record<string, number> = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING };
const KNIGHT_D = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ROOK_D = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_D = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Is square s attacked by the given side (0 white, 1 black)? */
function attacked(sq: Int8Array, s: number, bySide: number): boolean {
  const f = s & 7, r = s >> 3, col = bySide ? BLACK : 0;
  const pr = bySide ? r + 1 : r - 1;
  if (pr >= 0 && pr < 8) {
    if (f > 0 && sq[pr * 8 + f - 1] === (PAWN | col)) return true;
    if (f < 7 && sq[pr * 8 + f + 1] === (PAWN | col)) return true;
  }
  for (const [d, piece] of [[KNIGHT_D, KNIGHT], [KING_D, KING]] as const) {
    for (const [df, dr] of d) {
      const nf = f + df, nr = r + dr;
      if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && sq[nr * 8 + nf] === (piece | col)) return true;
    }
  }
  for (const [dirs, a] of [[ROOK_D, ROOK], [BISHOP_D, BISHOP]] as const) {
    for (const [df, dr] of dirs) {
      let nf = f + df, nr = r + dr;
      while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
        const p = sq[nr * 8 + nf];
        if (p) {
          if (p === (a | col) || p === (QUEEN | col)) return true;
          break;
        }
        nf += df; nr += dr;
      }
    }
  }
  return false;
}

/** True when the side to move can legally capture en passant onto ep. */
function epLegal(sq: Int8Array, ep: number, us: number): boolean {
  const pawn = PAWN | (us ? BLACK : 0);
  const victim = ep + (us ? 8 : -8); // the pawn that just moved two squares
  if (victim < 0 || victim > 63 || sq[victim] !== (PAWN | (us ? 0 : BLACK))) return false;
  let king = -1;
  for (let s = 0; s < 64; s++) if (sq[s] === (KING | (us ? BLACK : 0))) king = s;
  const vf = victim & 7;
  for (const df of [-1, 1]) {
    const f = vf + df;
    if (f < 0 || f > 7) continue;
    const from = (victim & ~7) + f;
    if (sq[from] !== pawn) continue;
    const saveV = sq[victim];
    sq[from] = 0; sq[victim] = 0; sq[ep] = pawn;
    const ok = king < 0 || !attacked(sq, king, us ^ 1);
    sq[from] = pawn; sq[victim] = saveV; sq[ep] = 0;
    if (ok) return true;
  }
  return false;
}

/** The book fingerprint of a position given as a FEN: [hi, lo], each an unsigned 32-bit number. */
export function fenHash(fen: string): [number, number] {
  const [placement, turn, castling = '-', epField = '-'] = fen.trim().split(/\s+/);
  const sq = new Int8Array(64);
  let hi = 0, lo = 0;
  const rows = placement.split('/');
  if (rows.length !== 8) throw new Error(`bad FEN: ${fen}`);
  for (let i = 0; i < 8; i++) {
    let f = 0;
    for (const ch of rows[i]) {
      if (ch >= '1' && ch <= '8') { f += Number(ch); continue; }
      const type = PIECE[ch.toLowerCase()];
      if (!type || f > 7) throw new Error(`bad FEN: ${fen}`);
      const piece = type | (ch === ch.toLowerCase() ? BLACK : 0), s = (7 - i) * 8 + f;
      sq[s] = piece;
      hi ^= Z_PIECE_HI[piece * 64 + s]; lo ^= Z_PIECE_LO[piece * 64 + s];
      f++;
    }
  }
  const black = turn === 'b' ? 1 : 0;
  let castle = 0;
  if (castling.includes('K')) castle |= 1;
  if (castling.includes('Q')) castle |= 2;
  if (castling.includes('k')) castle |= 4;
  if (castling.includes('q')) castle |= 8;
  hi ^= Z_CASTLE_HI[castle]; lo ^= Z_CASTLE_LO[castle];
  if (black) { hi ^= Z_SIDE_HI; lo ^= Z_SIDE_LO; }
  if (epField !== '-') {
    const ep = (epField.charCodeAt(1) - 49) * 8 + (epField.charCodeAt(0) - 97);
    if (ep >= 0 && ep < 64 && epLegal(sq, ep, black)) { hi ^= Z_EP_HI[ep & 7]; lo ^= Z_EP_LO[ep & 7]; }
  }
  return [hi >>> 0, lo >>> 0];
}

const PROMO_LETTER = ['', 'n', 'b', 'r', 'q'];

/** A book move (16 bits: from | to << 6 | promotion << 12) in UCI notation, such as "e2e4" or "e7e8q". */
export function moveToUci(code: number): string {
  const sq = (s: number) => String.fromCharCode(97 + (s & 7)) + String.fromCharCode(49 + (s >> 3));
  return sq(code & 63) + sq((code >> 6) & 63) + PROMO_LETTER[(code >> 12) & 7];
}
