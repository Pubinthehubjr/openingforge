// Streams games out of a Lichess monthly database file (https://database.lichess.org, CC0) without saving it.
import { Readable } from 'node:stream';
import { createZstdDecompress } from 'node:zlib';

export const USER_AGENT = 'OpeningForge opening-book builder (https://github.com/Pubinthehubjr/openingforge)';

// Rating bands by the players' average rating, and results, packed as slot = band * 3 + result.
export const BANDS = ['<1200', '1200-1599', '1600-1999', '2000-2399', '2400+'];
export const bandOf = (avg) => (avg < 1200 ? 0 : avg < 1600 ? 1 : avg < 2000 ? 2 : avg < 2400 ? 3 : 4);
const RESULT = { '1-0': 0, '1/2-1/2': 1, '0-1': 2 };

/** The game's slot (band * 3 + result), or -1 for games we leave out: unrated, bullet, or no result. */
export function slotOf(h) {
  const res = RESULT[h.Result];
  const we = Number(h.WhiteElo), be = Number(h.BlackElo);
  const tc = (h.TimeControl || '-').split('+');
  const est = Number(tc[0]) + 40 * Number(tc[1] || 0); // Lichess's own speed estimate: under 180 s is bullet
  if (res === undefined || !(we > 0) || !(be > 0) || !(est >= 180) || !/Rated/.test(h.Event || '')) return -1;
  return bandOf((we + be) / 2) * 3 + res;
}

/** SAN moves from a game's move text, without clocks, comments, numbers or annotations. */
export function sanMoves(moveText, max) {
  const out = [];
  for (let t of moveText.replace(/\{[^}]*\}/g, ' ').split(/\s+/)) {
    if (!t || /^\d+\.+$/.test(t) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)) continue;
    t = t.replace(/^\d+\.+/, '').replace(/[?!]+$/, '');
    if (!t) continue;
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Yields { headers, moveText } for each game. `stats.bytes` counts compressed bytes downloaded.
 * Stops downloading when the consumer stops iterating.
 */
/**
 * Downloads the file in pieces over a few connections at once (Lichess limits the speed of each
 * connection) and yields the pieces in order. Retries a piece a few times if a connection drops.
 */
async function* download(url, connections, stats) {
  const PIECE = 64 * 1024 * 1024;
  const head = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': USER_AGENT } });
  if (!head.ok) throw new Error(`Download failed: HTTP ${head.status}`);
  const size = Number(head.headers.get('content-length'));
  const pieces = Math.ceil(size / PIECE);
  const getPiece = async (i) => {
    let slowDowns = 0;
    for (let attempt = 1; ; attempt++) {
      try {
        const start = i * PIECE, end = Math.min(size, start + PIECE) - 1;
        const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Range: `bytes=${start}-${end}` } });
        if (res.status === 429 || res.status === 503) {
          // Lichess asks us to slow down: wait as long as it says (or a minute), without using up a retry.
          const wait = Number(res.headers.get('retry-after')) || 60;
          if (++slowDowns <= 30) { attempt--; await new Promise((r) => setTimeout(r, wait * 1000)); continue; }
        }
        if (res.status !== 206) throw new Error(`HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length !== end - start + 1) throw new Error('short piece');
        return buf;
      } catch (e) {
        if (attempt >= 5) throw new Error(`Piece ${i} failed: ${e.message}`);
        await new Promise((r) => setTimeout(r, 5000 * attempt));
      }
    }
  };
  const inFlight = new Map();
  let next = 0;
  for (let i = 0; i < pieces; i++) {
    while (next < pieces && next < i + connections) { inFlight.set(next, getPiece(next)); next++; }
    const buf = await inFlight.get(i);
    inFlight.delete(i);
    stats.bytes += buf.length;
    yield buf;
  }
}

export async function* streamGames(url, stats = { bytes: 0 }, connections = 4) {
  const body = Readable.from(download(url, connections, stats));
  const text = body.pipe(createZstdDecompress());
  text.setEncoding('utf8');
  let buf = '', headers = {}, moves = '';
  try {
    for await (const chunk of text) {
      buf += chunk;
      let start = 0, nl;
      while ((nl = buf.indexOf('\n', start)) >= 0) {
        const line = buf.slice(start, nl);
        start = nl + 1;
        if (line.charCodeAt(0) === 91 /* [ */) {
          if (moves) { yield { headers, moveText: moves }; headers = {}; moves = ''; }
          const m = /^\[(\w+) "(.*)"\]/.exec(line);
          if (m) headers[m[1]] = m[2];
        } else if (line.trim()) {
          moves += ' ' + line;
        } else if (moves) {
          yield { headers, moveText: moves };
          headers = {}; moves = '';
        }
      }
      buf = buf.slice(start);
    }
    if (moves) yield { headers, moveText: moves };
  } finally {
    body.destroy();
    text.destroy();
  }
}
