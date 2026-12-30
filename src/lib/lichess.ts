import { Chess } from 'chess.js';
import { fenHash } from '../book/hash';
import { Side } from './repertoire';

/** Downloads a player's public games from Lichess. No login is needed: anyone can read public games. */

/** Lichess asks every app to say what it is, and refuses game downloads that don't. */
export const USER_AGENT = 'OpeningForge (https://github.com/Pubinthehubjr/openingforge)';

/** How far into each game to compare with the repertoire: 20 moves each. */
export const MAX_PLIES = 40;

/** One of the user's games, cut down to what the comparison needs. */
export interface PlayedGame {
  id: string;
  /** The side the user played. */
  side: Side;
  opponent: string;
  speed: string;
  /** Epoch ms when the game started. */
  playedAt: number;
  /** How long it lasted. Games saved by earlier versions of the app don't have it. */
  seconds?: number;
  /** The player's rating at the time. Games saved by earlier versions of the app don't have it. */
  rating?: number;
  result: 'win' | 'draw' | 'loss';
  /** The first MAX_PLIES moves. */
  sans: string[];
  ucis: string[];
  /** A fingerprint of each position, starting with the one before the first move. */
  keys: string[];
}

export class LichessError extends Error {}

export function positionKey(fen: string): string {
  const [hi, lo] = fenHash(fen);
  return `${hi.toString(36)}.${lo.toString(36)}`;
}

/** Tidies what was typed or pasted: "@name", or a profile link. Null if it can't be a Lichess username. */
export function cleanUsername(text: string): string | null {
  const name = text.trim().replace(/^(https?:\/\/)?(www\.)?lichess\.org\/(@\/)?/i, '').replace(/^@/, '').split(/[/?#]/)[0];
  return /^[a-z0-9][a-z0-9_-]{1,29}$/i.test(name) ? name : null;
}

export function gamesUrl(username: string, opts: { max: number; since?: number; bullet: boolean }): string {
  const speeds = ['blitz', 'rapid', 'classical', 'correspondence', ...(opts.bullet ? ['bullet'] : [])];
  const since = opts.since ? `&since=${opts.since}` : '';
  return `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=${opts.max}&perfType=${speeds.join(',')}${since}`;
}

interface RawPlayer {
  user?: { id?: string; name?: string };
  rating?: number;
  aiLevel?: number;
}

/** Reads one line of Lichess's answer. Null for games that can't be compared, such as variants. */
export function parseGame(line: string, username: string): PlayedGame | null {
  const g = JSON.parse(line) as {
    id?: string;
    variant?: string;
    speed?: string;
    createdAt?: number;
    lastMoveAt?: number;
    winner?: 'white' | 'black';
    initialFen?: string;
    moves?: string;
    players?: { white?: RawPlayer; black?: RawPlayer };
  };
  if (!g.id || g.variant !== 'standard' || g.initialFen || !g.moves || !g.createdAt) return null;
  const me = username.toLowerCase();
  const side: Side | null = g.players?.white?.user?.id === me ? 'w' : g.players?.black?.user?.id === me ? 'b' : null;
  if (!side) return null;
  const other = side === 'w' ? g.players?.black : g.players?.white;
  const mine = side === 'w' ? g.players?.white : g.players?.black;

  const chess = new Chess();
  const sans: string[] = [];
  const ucis: string[] = [];
  const keys = [positionKey(chess.fen())];
  for (const san of g.moves.split(' ').slice(0, MAX_PLIES)) {
    let m;
    try {
      m = chess.move(san);
    } catch {
      return null;
    }
    sans.push(m.san);
    ucis.push(m.from + m.to + (m.promotion ?? ''));
    keys.push(positionKey(chess.fen()));
  }
  return {
    id: g.id,
    side,
    opponent: other?.user?.name ?? (other?.aiLevel ? `Stockfish level ${other.aiLevel}` : 'Anonymous'),
    speed: g.speed ?? '',
    playedAt: g.createdAt,
    seconds: g.lastMoveAt && g.lastMoveAt > g.createdAt ? Math.round((g.lastMoveAt - g.createdAt) / 1000) : undefined,
    rating: mine?.rating,
    result: !g.winner ? 'draw' : (g.winner === 'white') === (side === 'w') ? 'win' : 'loss',
    sans,
    ucis,
    keys,
  };
}

/** Lichess asks for one request at a time, whichever part of the app wants something. */
let line: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const mine = line.then(job);
  line = mine.catch(() => {});
  return mine;
}

async function downloadGames(username: string, opts: Parameters<typeof gamesUrl>[1], get: typeof fetch): Promise<string> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 45_000);
  try {
    const res = await get(gamesUrl(username, opts), {
      headers: { Accept: 'application/x-ndjson', 'User-Agent': USER_AGENT },
      signal: stop.signal,
    });
    if (res.status === 404) throw new LichessError(`Lichess has no open account called "${username}". Check the spelling.`);
    if (res.status === 429) throw new LichessError('Lichess is asking us to slow down. Wait a minute, then try again.');
    if (!res.ok) throw new LichessError(`Lichess could not send the games (error ${res.status}). Try again later.`);
    return await res.text();
  } catch (e) {
    if (e instanceof LichessError) throw e;
    throw new LichessError('Could not reach Lichess. Check your internet connection, then try again.');
  } finally {
    clearTimeout(timer);
  }
}

/** Downloads games, newest first. Throws a LichessError whose message can be shown to the user. */
export async function fetchGames(
  username: string,
  opts: { max: number; since?: number; bullet: boolean },
  onProgress?: (done: number, total: number) => void,
  get: typeof fetch = fetch,
): Promise<PlayedGame[]> {
  const text = await inTurn(() => downloadGames(username, opts, get));
  const lines = text.split('\n').filter((l) => l.trim());
  const games: PlayedGame[] = [];
  for (let i = 0; i < lines.length; i++) {
    let game: PlayedGame | null;
    try {
      game = parseGame(lines[i], username);
    } catch {
      throw new LichessError('The download from Lichess was cut short. Try again.');
    }
    if (game) games.push(game);
    onProgress?.(i + 1, lines.length);
    // Working through the moves is slow on a phone: let the screen update between games.
    await new Promise((r) => setTimeout(r, 0));
  }
  return games;
}

/** Reads Lichess's summary of a player's days: how many puzzles they did on each, by date. */
export function parsePuzzles(data: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!Array.isArray(data)) return out;
  for (const d of data as { interval?: { start?: number }; puzzles?: { score?: { win?: number; loss?: number; draw?: number } } }[]) {
    const score = d?.puzzles?.score;
    if (!score || !d.interval?.start) continue;
    // Lichess's days start at midnight UTC, so the date is read in UTC too.
    out[new Date(d.interval.start).toISOString().slice(0, 10)] = (score.win ?? 0) + (score.loss ?? 0) + (score.draw ?? 0);
  }
  return out;
}

/** Puzzles done on recent days. They are extra, so an error only means none are found. */
export async function fetchPuzzles(username: string, get: typeof fetch = fetch): Promise<Record<string, number>> {
  return inTurn(async () => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 20_000);
    try {
      const res = await get(`https://lichess.org/api/user/${encodeURIComponent(username)}/activity`, {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
        signal: stop.signal,
      });
      return res.ok ? parsePuzzles(await res.json()) : {};
    } catch {
      return {};
    } finally {
      clearTimeout(timer);
    }
  });
}
