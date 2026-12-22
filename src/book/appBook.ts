import { fenHash, moveToUci } from './hash';

/**
 * Reads the opening book file made by scripts/book/appbook.mjs (format OFAPP1, described there). The
 * file is never loaded whole: each lookup reads a few hundred bytes at known places, so a 200 MB book
 * needs well under 1 MB of memory. Everything here is plain TypeScript, so it runs in tests on a computer.
 */

/** Something that can read bytes at a position: a file handle on the phone, or a file in tests. */
export interface ByteSource {
  /** Up to `length` bytes starting at `offset` (fewer only at the end of the file). */
  read(offset: number, length: number): Uint8Array;
  /** Total size in bytes. */
  size: number;
}

/** Game counts: White wins, draws, Black wins. */
export interface Results {
  white: number;
  draws: number;
  black: number;
  games: number;
}

export interface BookMove {
  uci: string;
  /** All rated non-bullet games. */
  all: Results;
  /** Games whose two players averaged 2000 or more. */
  strong: Results;
}

export interface BookInfo {
  version: number;
  positions: number;
  /** A position is in the book only if at least this many games reached it. */
  minGames: number;
  /** Games the book was counted from, and over how many months. */
  sourceGames: number;
  months: number;
}

export class BookError extends Error {}

const MAGIC = 'OFAPP1\0\0';
const HEAD = 32;
const BUCKETS = 65536;

const u32 = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;
const results = (white: number, draws: number, black: number): Results => ({ white, draws, black, games: white + draws + black });

export class AppBook {
  readonly info: BookInfo;
  private readonly index: Uint32Array;
  private readonly keysAt: number;
  private readonly offsAt: number;
  private readonly dataAt: number;

  /** Checks the header and reads the 256 KB bucket index. Throws BookError if this is not a usable book. */
  constructor(private readonly src: ByteSource) {
    if (src.size < HEAD + 4 * (BUCKETS + 1)) throw new BookError('The book file is too small.');
    const head = src.read(0, HEAD);
    if (String.fromCharCode(...head.subarray(0, 8)) !== MAGIC) throw new BookError('This is not an OpeningForge book file.');
    const version = u32(head, 8);
    if (version !== 1) throw new BookError(`This book needs a newer version of the app (book format ${version}).`);
    const positions = u32(head, 12);
    this.info = { version, positions, minGames: u32(head, 16), sourceGames: u32(head, 20), months: u32(head, 24) };
    const raw = src.read(HEAD, 4 * (BUCKETS + 1));
    this.index = new Uint32Array(BUCKETS + 1);
    for (let b = 0; b <= BUCKETS; b++) this.index[b] = u32(raw, 4 * b);
    this.keysAt = HEAD + 4 * (BUCKETS + 1);
    this.offsAt = this.keysAt + 4 * positions;
    this.dataAt = this.offsAt + 4 * positions;
    // The header gives the data section's length, so a download that stopped early is caught here.
    if (this.index[BUCKETS] !== positions || src.size !== this.dataAt + u32(head, 28)) {
      throw new BookError('The book file is damaged or incomplete.');
    }
  }

  /** The book's moves from a position, most played first, or undefined if the position is not in the book. */
  movesFromFen(fen: string): BookMove[] | undefined {
    const [hi, lo] = fenHash(fen);
    return this.movesFromHash(hi, lo);
  }

  movesFromHash(hi: number, lo: number): BookMove[] | undefined {
    const b = hi >>> 16, key = (((hi & 0xffff) << 16) | (lo >>> 16)) >>> 0;
    const first = this.index[b], count = this.index[b + 1] - first;
    if (count <= 0) return undefined;
    const keys = this.src.read(this.keysAt + 4 * first, 4 * count);
    let l = 0, r = count - 1, found = -1;
    while (l <= r) {
      const m = (l + r) >>> 1, k = u32(keys, 4 * m);
      if (k < key) l = m + 1;
      else if (k > key) r = m - 1;
      else { found = first + m; break; }
    }
    if (found < 0) return undefined;
    const start = this.dataAt + u32(this.src.read(this.offsAt + 4 * found, 4), 0);
    // Read a chunk that usually holds the whole entry; read more if it doesn't.
    for (let len = 1024; ; len *= 4) {
      const moves = decode(this.src.read(start, len));
      if (moves) return moves;
      if (start + len >= this.src.size) throw new BookError('The book file is damaged.');
    }
  }
}

/** Decodes one position's moves, or returns undefined if the bytes run out first. */
function decode(b: Uint8Array): BookMove[] | undefined {
  let q = 0;
  const v = () => {
    let x = 0, s = 1, c;
    do {
      if (q >= b.length) throw RangeError();
      c = b[q++];
      x += (c & 127) * s;
      s *= 128;
    } while (c & 128);
    return x;
  };
  try {
    const n = v(), out: BookMove[] = [];
    for (let i = 0; i < n; i++) {
      if (q + 2 > b.length) return undefined;
      const mv = b[q] | (b[q + 1] << 8);
      q += 2;
      out.push({ uci: moveToUci(mv), all: results(v(), v(), v()), strong: results(v(), v(), v()) });
    }
    return out;
  } catch (e) {
    if (e instanceof RangeError) return undefined;
    throw e;
  }
}
