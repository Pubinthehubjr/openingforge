import { PlayedGame, positionKey } from './lichess';
import { lineOpening } from './openings';
import { CardState, ROOT_ID, Repertoire, Side, isUserMove, pathTo, turnOf } from './repertoire';

/**
 * Compares the user's real games with their lines. A game is compared by position, so reaching a line
 * by a different move order counts as following it.
 *
 * Where a game left the repertoire for good:
 * - "you": you had a move prepared and played another;
 * - "opponent": they played a move you have no answer to, though you have prepared others;
 * - "end": your line had run out (or the game ended first), so there was nothing left to follow.
 */
export type LeftBy = 'you' | 'opponent' | 'end';

export interface Departure {
  /** The same position and move, from however many games. */
  key: string;
  side: Side;
  by: 'you' | 'opponent';
  /** The saved position the game left from. */
  nodeId: string;
  /** The move played instead, and the game's moves up to and including it. */
  uci: string;
  sans: string[];
  /** For "you": the moves that were prepared here. */
  expected: string[];
  opening?: string;
  /** Newest first. */
  games: PlayedGame[];
}

export interface ScanResult {
  departures: Departure[];
  /** Games on a side that has lines. */
  compared: number;
  /** Compared games where you played every prepared move. */
  followed: number;
  /** Games on a side with no lines yet. */
  skipped: number;
  /** For each compared game, newest first, how many moves it followed the lines. */
  followedFor: number[];
}

type Index = Map<string, string[]>;

/** Every saved position, by fingerprint. The same position can be saved on several lines. */
function indexPositions(rep: Repertoire): Index {
  const index: Index = new Map();
  for (const n of Object.values(rep.nodes)) {
    const k = positionKey(n.fen);
    const list = index.get(k);
    if (list) list.push(n.id);
    else index.set(k, [n.id]);
  }
  return index;
}

/** Where one game left the repertoire: the last of its positions that is saved. */
function leaveGame(rep: Repertoire, index: Index, game: PlayedGame): { by: LeftBy; ply: number; nodes: string[] } {
  let ply = 0;
  for (let i = game.keys.length - 1; i > 0; i--) {
    if (index.has(game.keys[i])) {
      ply = i;
      break;
    }
  }
  const nodes = index.get(game.keys[ply]) ?? [ROOT_ID];
  const prepared = nodes.some((id) => rep.nodes[id].children.length > 0);
  if (ply >= game.sans.length || !prepared) return { by: 'end', ply, nodes };
  return { by: turnOf(rep.nodes[nodes[0]].fen) === rep.side ? 'you' : 'opponent', ply, nodes };
}

export function scanGames(reps: Repertoire[], games: PlayedGame[]): ScanResult {
  const found = new Map<string, Departure>();
  const result: ScanResult = { departures: [], compared: 0, followed: 0, skipped: 0, followedFor: [] };
  const sides = new Map<Side, { rep: Repertoire; index: Index }>();
  for (const rep of reps) if (rep.nodes[ROOT_ID].children.length > 0) sides.set(rep.side, { rep, index: indexPositions(rep) });

  for (const game of [...games].sort((a, b) => b.playedAt - a.playedAt)) {
    const s = sides.get(game.side);
    if (!s) {
      result.skipped++;
      continue;
    }
    result.compared++;
    const { rep, index } = s;
    const { by, ply, nodes } = leaveGame(rep, index, game);
    result.followedFor.push(Math.ceil(ply / 2));
    if (by !== 'you') result.followed++;
    if (by === 'end') continue;
    const uci = game.ucis[ply];
    const key = `${game.side}:${game.keys[ply]}:${uci}`;
    const seen = found.get(key);
    if (seen) {
      seen.games.push(game);
      continue;
    }
    const nodeId = nodes.find((id) => rep.nodes[id].children.length > 0)!;
    found.set(key, {
      key,
      side: game.side,
      by,
      nodeId,
      uci,
      sans: game.sans.slice(0, ply + 1),
      expected: by === 'you' ? nodes.flatMap((id) => rep.nodes[id].children) : [],
      opening: lineOpening(pathTo(rep, nodeId).map((n) => n.fen)),
      games: [game],
    });
  }
  // Most repeated first, then most recent.
  result.departures = [...found.values()].sort(
    (a, b) => b.games.length - a.games.length || b.games[0].playedAt - a.games[0].playedAt,
  );
  return result;
}

/** How many games each average is over. */
export const FOLLOW_GAMES = 20;

/**
 * For how many moves recent games followed the lines, on average, and the same for the games before those.
 * Null until there are enough games to mean something.
 */
export function followedMoves(scan: ScanResult | null): { now: number; before: number | null } | null {
  if (!scan || scan.followedFor.length < FOLLOW_GAMES) return null;
  const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
  const before = scan.followedFor.slice(FOLLOW_GAMES, 2 * FOLLOW_GAMES);
  return { now: average(scan.followedFor.slice(0, FOLLOW_GAMES)), before: before.length === FOLLOW_GAMES ? average(before) : null };
}

/** True once a prepared move has been practised since the last game that missed it. */
export function practisedSince(rep: Repertoire, d: Departure): boolean {
  return d.expected.some((id) => (rep.cards[id]?.lastReviewed ?? 0) > d.games[0].playedAt);
}

/**
 * Brings the moves missed in real games back for review now, as if they were missed in a drill. Moves
 * already waiting to be relearned are left alone, so doing this twice costs nothing extra.
 */
export function bringBack(rep: Repertoire, nodeIds: string[], now = Date.now()): Repertoire {
  const cards = { ...rep.cards };
  let changed = false;
  for (const id of nodeIds) {
    const c: CardState | undefined = cards[id];
    if (!c || !isUserMove(rep, id) || (c.due <= now && c.reps === 0)) continue;
    cards[id] = { ...c, reps: 0, interval: 0, lapses: c.lapses + 1, rights: 0, ease: Math.max(1.3, c.ease - 0.2), due: now };
    changed = true;
  }
  return changed ? { ...rep, cards } : rep;
}
