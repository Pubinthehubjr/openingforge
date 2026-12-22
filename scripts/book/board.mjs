// A minimal, fast chess board for the opening-book builder. It only replays moves that are already known
// to be legal (they come from chess.js), and keeps a 64-bit Zobrist hash of the position: pieces, side to
// move, castling rights, and the en passant square only when an en passant capture is legal (the same rule
// chess.js uses when it writes a FEN). Two positions get the same hash exactly when their FENs match
// (apart from the move counters), barring a 64-bit hash collision.

// Pieces: 1..6 = white P N B R Q K, 9..14 = black P N B R Q K. Squares: 0 = a1 ... 63 = h8.
export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6, BLACK = 8;

// Deterministic random 64-bit numbers (splitmix64), so every build and the app use the same hash keys.
// The generator must be non-linear: with a linear one (such as xorshift) different positions cancel
// out to the same hash far more often than chance.
let seed = 0x0f0e1d2c3b4a5968n;
const MASK = (1n << 64n) - 1n;
function rnd64() {
  seed = (seed + 0x9e3779b97f4a7c15n) & MASK;
  let z = seed;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK;
  z ^= z >> 31n;
  return [Number(z >> 32n), Number(z & 0xffffffffn)];
}
function table(n) {
  const hi = new Uint32Array(n), lo = new Uint32Array(n);
  for (let i = 0; i < n; i++) [hi[i], lo[i]] = rnd64();
  return [hi, lo];
}
const [Z_PIECE_HI, Z_PIECE_LO] = table(16 * 64);
const [[Z_SIDE_HI], [Z_SIDE_LO]] = table(1);
const [Z_CASTLE_HI, Z_CASTLE_LO] = table(16);
const [Z_EP_HI, Z_EP_LO] = table(8);

const KNIGHT_D = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ROOK_D = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_D = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const PROMO = [0, KNIGHT, BISHOP, ROOK, QUEEN];
const PROMO_LETTER = ['', 'n', 'b', 'r', 'q'];

/** Packs a move into 16 bits: from (6) | to (6) | promotion (3: 0 none, 1 n, 2 b, 3 r, 4 q). */
export function encodeMove(from, to, promotion) {
  const p = promotion ? PROMO_LETTER.indexOf(promotion) : 0;
  return from | (to << 6) | (p << 12);
}
export function squareIndex(name) {
  return (name.charCodeAt(1) - 49) * 8 + (name.charCodeAt(0) - 97);
}
export function moveToUci(code) {
  const sq = (s) => String.fromCharCode(97 + (s & 7)) + String.fromCharCode(49 + (s >> 3));
  return sq(code & 63) + sq((code >> 6) & 63) + PROMO_LETTER[(code >> 12) & 7];
}

export class Board {
  constructor() {
    this.sq = new Int8Array(64);
    this.reset();
  }

  reset() {
    const back = [ROOK, KNIGHT, BISHOP, QUEEN, KING, BISHOP, KNIGHT, ROOK];
    this.sq.fill(0);
    for (let f = 0; f < 8; f++) {
      this.sq[f] = back[f];
      this.sq[8 + f] = PAWN;
      this.sq[48 + f] = PAWN | BLACK;
      this.sq[56 + f] = back[f] | BLACK;
    }
    this.black = 0; // side to move: 0 white, 1 black
    this.castle = 15; // 1 K, 2 Q, 4 k, 8 q
    this.ep = -1; // target square of the last double pawn push, or -1
    this.kings = [4, 60];
    this.phi = 0; this.plo = 0;
    for (let s = 0; s < 64; s++) if (this.sq[s]) this.toggle(this.sq[s], s);
  }

  toggle(piece, s) {
    this.phi ^= Z_PIECE_HI[piece * 64 + s];
    this.plo ^= Z_PIECE_LO[piece * 64 + s];
  }

  /** Is square s attacked by the given side (0 white, 1 black)? */
  attacked(s, bySide) {
    const sq = this.sq, f = s & 7, r = s >> 3, col = bySide ? BLACK : 0;
    const pr = bySide ? r + 1 : r - 1; // rank the attacking pawns stand on
    if (pr >= 0 && pr < 8) {
      if (f > 0 && sq[pr * 8 + f - 1] === (PAWN | col)) return true;
      if (f < 7 && sq[pr * 8 + f + 1] === (PAWN | col)) return true;
    }
    for (const [df, dr] of KNIGHT_D) {
      const nf = f + df, nr = r + dr;
      if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && sq[nr * 8 + nf] === (KNIGHT | col)) return true;
    }
    for (const [df, dr] of KING_D) {
      const nf = f + df, nr = r + dr;
      if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && sq[nr * 8 + nf] === (KING | col)) return true;
    }
    for (const [dirs, a, b] of [[ROOK_D, ROOK, QUEEN], [BISHOP_D, BISHOP, QUEEN]]) {
      for (const [df, dr] of dirs) {
        let nf = f + df, nr = r + dr;
        while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
          const p = sq[nr * 8 + nf];
          if (p) {
            if (p === (a | col) || p === (b | col)) return true;
            break;
          }
          nf += df; nr += dr;
        }
      }
    }
    return false;
  }

  /** True when the side to move has a legal en passant capture onto this.ep (the chess.js FEN rule). */
  epLegal() {
    if (this.ep < 0) return false;
    const us = this.black, pawn = PAWN | (us ? BLACK : 0);
    const victim = this.ep + (us ? 8 : -8); // the pawn that just double-moved
    const vf = victim & 7;
    for (const df of [-1, 1]) {
      const f = vf + df;
      if (f < 0 || f > 7) continue;
      const from = (victim & ~7) + f;
      if (this.sq[from] !== pawn) continue;
      // Try the capture and see if it leaves our king in check.
      const sq = this.sq, saveV = sq[victim];
      sq[from] = 0; sq[victim] = 0; sq[this.ep] = pawn;
      const ok = !this.attacked(this.kings[us], us ^ 1);
      sq[from] = pawn; sq[victim] = saveV; sq[this.ep] = 0;
      if (ok) return true;
    }
    return false;
  }

  /** The position's hash as two 32-bit halves. */
  hash() {
    let hi = this.phi ^ Z_CASTLE_HI[this.castle], lo = this.plo ^ Z_CASTLE_LO[this.castle];
    if (this.black) { hi ^= Z_SIDE_HI; lo ^= Z_SIDE_LO; }
    if (this.epLegal()) { hi ^= Z_EP_HI[this.ep & 7]; lo ^= Z_EP_LO[this.ep & 7]; }
    return [hi >>> 0, lo >>> 0];
  }

  /** Would moving from -> to leave the mover's own king in check? (Plain moves only.) */
  leavesKingInCheck(from, to) {
    const sq = this.sq, p = sq[from], cap = sq[to], us = p & BLACK ? 1 : 0;
    sq[to] = p; sq[from] = 0;
    const k = (p & 7) === KING ? to : this.kings[us];
    const bad = this.attacked(k, us ^ 1);
    sq[from] = p; sq[to] = cap;
    return bad;
  }

  /**
   * Reads a move in standard notation (as Lichess writes it) for the side to move and returns it packed
   * by encodeMove, or -1 if it cannot be read. Assumes the move is legal, as moves in finished games are.
   */
  parseSan(san) {
    const us = this.black, col = us ? BLACK : 0, back = us ? 56 : 0;
    san = san.replace(/[+#]+$/, '');
    if (san === 'O-O') return encodeMove(back + 4, back + 6);
    if (san === 'O-O-O') return encodeMove(back + 4, back + 2);
    const m = /^([NBRQK])?([a-h])?([1-8])?(x)?([a-h])([1-8])(?:=?([NBRQ]))?$/.exec(san);
    if (!m) return -1;
    const to = (m[6].charCodeAt(0) - 49) * 8 + (m[5].charCodeAt(0) - 97);
    const promo = m[7] ? m[7].toLowerCase() : undefined;
    const sq = this.sq;
    if (!m[1]) {
      const dir = us ? -8 : 8;
      let from;
      if (m[4]) from = to - dir - (to & 7) + (m[2].charCodeAt(0) - 97);
      else from = sq[to - dir] === (PAWN | col) ? to - dir : to - 2 * dir;
      if (from < 0 || from > 63 || sq[from] !== (PAWN | col)) return -1;
      return encodeMove(from, to, promo);
    }
    const type = { N: KNIGHT, B: BISHOP, R: ROOK, Q: QUEEN, K: KING }[m[1]];
    const want = type | col;
    const ff = m[2] ? m[2].charCodeAt(0) - 97 : -1, fr = m[3] ? m[3].charCodeAt(0) - 49 : -1;
    const tf = to & 7, tr = to >> 3;
    const found = [];
    const consider = (s) => {
      if (sq[s] !== want) return;
      if (ff >= 0 && (s & 7) !== ff) return;
      if (fr >= 0 && s >> 3 !== fr) return;
      found.push(s);
    };
    if (type === KNIGHT || type === KING) {
      for (const [df, dr] of type === KNIGHT ? KNIGHT_D : KING_D) {
        const f = tf - df, r = tr - dr;
        if (f >= 0 && f < 8 && r >= 0 && r < 8) consider(r * 8 + f);
      }
    } else {
      const dirs = type === ROOK ? ROOK_D : type === BISHOP ? BISHOP_D : ROOK_D.concat(BISHOP_D);
      for (const [df, dr] of dirs) {
        let f = tf + df, r = tr + dr;
        while (f >= 0 && f < 8 && r >= 0 && r < 8) {
          const s = r * 8 + f;
          if (sq[s]) { consider(s); break; }
          f += df; r += dr;
        }
      }
    }
    if (found.length > 1) {
      const legal = found.filter((s) => !this.leavesKingInCheck(s, to));
      if (legal.length !== 1) return -1;
      return encodeMove(legal[0], to, promo);
    }
    return found.length === 1 ? encodeMove(found[0], to, promo) : -1;
  }

  /** Plays a move packed by encodeMove. The move must be legal. */
  play(code) {
    const sq = this.sq;
    const from = code & 63, to = (code >> 6) & 63, promo = PROMO[(code >> 12) & 7];
    const p = sq[from], type = p & 7, col = p & BLACK;
    const cap = sq[to];
    this.toggle(p, from);
    sq[from] = 0;
    if (cap) this.toggle(cap, to);
    if (type === PAWN && to === this.ep && !cap) {
      const v = to + (col ? 8 : -8);
      this.toggle(sq[v], v);
      sq[v] = 0;
    }
    if (type === KING && Math.abs(to - from) === 2) {
      const rf = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1;
      const rook = sq[rf];
      this.toggle(rook, rf); sq[rf] = 0;
      this.toggle(rook, rt); sq[rt] = rook;
    }
    const placed = promo ? promo | col : p;
    sq[to] = placed;
    this.toggle(placed, to);
    if (type === KING) this.kings[col ? 1 : 0] = to;
    for (const s of [from, to]) {
      if (s === 4) this.castle &= ~3;
      else if (s === 7) this.castle &= ~1;
      else if (s === 0) this.castle &= ~2;
      else if (s === 60) this.castle &= ~12;
      else if (s === 63) this.castle &= ~4;
      else if (s === 56) this.castle &= ~8;
    }
    this.ep = type === PAWN && Math.abs(to - from) === 16 ? (from + to) >> 1 : -1;
    this.black ^= 1;
  }
}
