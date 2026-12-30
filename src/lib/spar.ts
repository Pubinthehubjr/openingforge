import { Chess } from 'chess.js';
import type { BookMove } from '../book/appBook';
import type { Pool } from '../book/bookView';
import { Check, levelOf } from './mistakes';
import { Habits, habitMove } from './opponent';
import { ROOT_ID, Repertoire, Side, pathTo, turnOf } from './repertoire';

/**
 * Sparring: a game from the start where the opponent plays real moves from the opening book while you
 * play your repertoire from memory. Once you are out of your lines (you left them, or they ended) the
 * opponent is Stockfish at the chosen strength. Nothing stops the game; what happened is noted.
 */

// ---- Difficulty ----

/** The slider is in Lichess blitz rating points. */
export const RATING_MIN = 800;
export const RATING_MAX = 2600;
export const RATING_STEP = 100;

/**
 * Rough equivalents of Lichess blitz ratings, checked in December 2026. Chess.com blitz is from ChessGoals (July 2026,
 * 1,935 players with both; chessgoals.com/rating-comparison), carried on below 1090. FIDE is halfway between ChessGoals
 * and ChessDojo (chessdojo.club/material/ratings), which differ by 100 to 170 points: ChessGoals counts only people who
 * play over the board, which makes the lower ratings look high. FIDE ratings start at 1400.
 */
const RATINGS: [lichess: number, chesscom: number, fide: number][] = [
  [800, 100, 0],
  [1090, 500, 0],
  [1300, 815, 1400],
  [1490, 1100, 1550],
  [1685, 1400, 1660],
  [1820, 1600, 1735],
  [1950, 1800, 1810],
  [2080, 2000, 1895],
  [2210, 2200, 1990],
  [2340, 2400, 2110],
  [2475, 2600, 2210],
  [2600, 2785, 2300],
];
/** The Lichess rating at which FIDE's scale begins. */
const FIDE_FROM = 1300;

/**
 * The strength asked of Stockfish. Its scale is like FIDE's before 2024, when FIDE raised everyone below 2000 by two
 * fifths of the way there, so it is lower than the FIDE ratings above.
 */
const ENGINE: [lichess: number, engine: number][] = [
  [800, 500],
  [1200, 850],
  [1500, 1250],
  [1800, 1500],
  [2000, 1700],
  [2200, 1900],
  [2500, 2200],
  [2600, 2300],
];

/** Reads a table's column at a Lichess rating, in a straight line between its rows. */
function interpolate(table: number[][], l: number, col: number): number {
  if (l <= table[0][0]) return table[0][col];
  for (let i = 1; i < table.length; i++) {
    const [l1] = table[i];
    if (l <= l1) {
      const [l0] = table[i - 1];
      const t = (l - l0) / (l1 - l0);
      return table[i - 1][col] + t * (table[i][col] - table[i - 1][col]);
    }
  }
  return table[table.length - 1][col];
}

const round50 = (n: number) => Math.round(n / 50) * 50;

export interface RatingScales {
  lichess: number;
  chesscom: number;
  /** Null below FIDE's lowest rating. */
  fide: number | null;
}

export function ratingScales(lichess: number): RatingScales {
  return {
    lichess,
    chesscom: round50(interpolate(RATINGS, lichess, 1)),
    fide: lichess >= FIDE_FROM ? round50(interpolate(RATINGS, lichess, 2)) : null,
  };
}

/** Whose games the book opponent copies: strong players' from 2000 up. */
export function bookPool(lichess: number): Pool {
  return lichess >= 2000 ? 'strong' : 'all';
}

/** Stockfish's weakest setting. */
export const ENGINE_MIN_ELO = 1320;

export interface EngineStrength {
  /** For Stockfish's UCI_Elo. */
  elo: number;
  /** Below Stockfish's weakest setting: chance of playing one of its other top moves instead of its choice. */
  slip: number;
  /** Thinking time per move, in ms. */
  movetime: number;
}

/** How Stockfish plays at a slider rating, aiming at about that playing strength. */
export function engineStrength(lichess: number): EngineStrength {
  const target = Math.round(interpolate(ENGINE, lichess, 1));
  const elo = Math.max(ENGINE_MIN_ELO, Math.min(3190, target));
  const slip = target >= ENGINE_MIN_ELO ? 0 : Math.min(0.6, (ENGINE_MIN_ELO - target) / 1500);
  return { elo, slip, movetime: lichess >= 2000 ? 900 : 500 };
}

/**
 * Picks Stockfish's move: its choice, or below its weakest setting sometimes one of its other top
 * moves, so weaker settings make more mistakes. `lines` are its top moves, best first.
 */
export function engineMove(lines: string[], strength: EngineStrength, rand: () => number): string | undefined {
  if (lines.length > 1 && rand() < strength.slip) return lines[1 + Math.floor(rand() * (lines.length - 1))];
  return lines[0];
}

/** A Lichess rating as the nearest strength on offer. */
export const nearestRating = (lichess: number) =>
  Math.max(RATING_MIN, Math.min(RATING_MAX, Math.round(lichess / RATING_STEP) * RATING_STEP));

// ---- The opponent's moves from the book ----

/** A move chosen at random, as often as the book's games chose it. */
export function pickBookMove(moves: BookMove[], pool: Pool, rand: () => number): string | undefined {
  const total = moves.reduce((t, m) => t + m[pool].games, 0);
  if (total === 0) return undefined;
  let r = rand() * total;
  for (const m of moves) {
    r -= m[pool].games;
    if (r < 0) return m.uci;
  }
  return moves[moves.length - 1].uci;
}

type Lookup = (fen: string) => BookMove[] | null | undefined;

export type OpponentChoice =
  /** A fixed move to reach the chosen opening. */
  | { kind: 'trunk'; uci: string }
  /** A move the real player being copied has played here. */
  | { kind: 'habit'; uci: string }
  /** A move from the book, or from your prepared replies if the book lacks the position. */
  | { kind: 'book'; uci: string }
  /** Out of your lines: ask Stockfish. */
  | { kind: 'engine' };

/**
 * The opponent's next move. `trunk` holds the moves that lead to the chosen opening (UCI, from the
 * start); while the game is still on them, the opponent plays them. In your lines, it plays as people do
 * (which may be a move you have not prepared); out of them, Stockfish takes over.
 */
export function opponentChoice(opts: {
  rep: Repertoire;
  /** Where the game is in your lines, or null once out of them. */
  nodeId: string | null;
  fen: string;
  ply: number;
  trunk: string[];
  lookup: Lookup;
  pool: Pool;
  rand: () => number;
  /** What the real player being copied plays, if there is one. They come before anything else. */
  habits?: Habits;
}): OpponentChoice {
  const { rep, nodeId, fen, ply, trunk, lookup, pool, rand, habits } = opts;
  const theirs = habits && habitMove(habits, fen, rand);
  if (theirs) return { kind: 'habit', uci: theirs };
  if (nodeId !== null && ply < trunk.length) return { kind: 'trunk', uci: trunk[ply] };
  const node = nodeId !== null ? rep.nodes[nodeId] : undefined;
  if (!node || node.children.length === 0) return { kind: 'engine' };
  const moves = lookup(fen);
  const fromBook = moves ? pickBookMove(moves, pool, rand) : undefined;
  if (fromBook) return { kind: 'book', uci: fromBook };
  const prepared = node.children.map((c) => rep.nodes[c].uci);
  return { kind: 'book', uci: prepared[Math.floor(rand() * prepared.length)] };
}

/** The moves (UCI) that lead from the start to `nodeId`: the trunk for sparring in one opening. */
export function trunkTo(rep: Repertoire, nodeId: string): string[] {
  return nodeId === ROOT_ID ? [] : pathTo(rep, nodeId).map((n) => n.uci);
}

// ---- Following the game through your lines ----

export type SparEvent =
  /** You played a move that is not in your lines. */
  | { kind: 'left'; ply: number; nodeId: string; san: string; expected: string[] }
  /** The opponent played a move you have not prepared. */
  | { kind: 'newMove'; ply: number; nodeId: string; uci: string; san: string; chance: number | null }
  /** The game reached the end of one of your lines. */
  | { kind: 'linesEnd'; ply: number; nodeId: string };

export interface SparTrack {
  /** Where the game is in your lines, or null once out of them. */
  nodeId: string | null;
  /** Your moves played from your lines. */
  knew: number;
  /** Chance of this game's opponent moves so far, playing your lines (for "1 in N"); null if unknown. */
  chance: number | null;
  events: SparEvent[];
}

export const startTrack = (rep: Repertoire): SparTrack => {
  const root = rep.nodes[ROOT_ID];
  const events: SparEvent[] = root.children.length === 0 ? [{ kind: 'linesEnd', ply: 0, nodeId: ROOT_ID }] : [];
  return { nodeId: events.length ? null : ROOT_ID, knew: 0, chance: 1, events };
};

/**
 * Follows one move of the game (played from `fen`, the `ply`-th move, counting from 0) through your
 * lines, noting when you leave them, when the opponent plays something new, and when they end.
 */
export function trackMove(rep: Repertoire, track: SparTrack, fen: string, ply: number, uci: string, lookup: Lookup, pool: Pool): SparTrack {
  if (track.nodeId === null) return track;
  const node = rep.nodes[track.nodeId];
  const userMoved = turnOf(fen) === rep.side;
  const child = node.children.find((c) => rep.nodes[c].uci === uci);
  const san = sanOf(fen, uci);
  let chance = track.chance;
  if (!userMoved && chance !== null) {
    const moves = lookup(fen);
    const total = moves?.reduce((t, m) => t + m[pool].games, 0) ?? 0;
    const games = moves?.find((m) => m.uci === uci)?.[pool].games ?? 0;
    chance = total > 0 ? (chance * games) / total : null;
  }
  if (!child) {
    const event: SparEvent = userMoved
      ? { kind: 'left', ply, nodeId: node.id, san, expected: node.children.map((c) => rep.nodes[c].san) }
      : { kind: 'newMove', ply, nodeId: node.id, uci, san, chance: chance && chance > 0 ? chance : null };
    return { nodeId: null, knew: track.knew, chance, events: [...track.events, event] };
  }
  const next = rep.nodes[child];
  const events = next.children.length === 0 ? [...track.events, { kind: 'linesEnd' as const, ply: ply + 1, nodeId: child }] : track.events;
  return { nodeId: next.children.length === 0 ? null : child, knew: track.knew + (userMoved ? 1 : 0), chance, events };
}

function sanOf(fen: string, uci: string): string {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return uci;
  }
}

// ---- After the game ----

export interface SparResult {
  outcome: 'win' | 'loss' | 'draw';
  /** How it ended, such as "by checkmate". */
  how: string;
}

/**
 * The result once the game is over by the rules, from the user's side. `fens` are the positions so far,
 * this one included, for spotting a repetition.
 */
export function resultOf(chess: Chess, side: Side, fens: string[]): SparResult | undefined {
  if (chess.isCheckmate()) return { outcome: chess.turn() === side ? 'loss' : 'win', how: 'by checkmate' };
  if (chess.isStalemate()) return { outcome: 'draw', how: 'by stalemate' };
  const position = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
  const now = position(chess.fen());
  if (fens.filter((f) => position(f) === now).length >= 3) return { outcome: 'draw', how: 'by repetition' };
  if (chess.isInsufficientMaterial()) return { outcome: 'draw', how: 'not enough pieces to mate' };
  if (chess.isDraw()) return { outcome: 'draw', how: 'by the 50-move rule' };
  return undefined;
}

/**
 * The user's moves (as plies, counting from 0) for Stockfish to check: those after their lines ended or
 * were left, including the move that left them. Moves from their lines have the Mistake check.
 */
export function pliesToCheck(moveCount: number, side: Side, events: SparEvent[]): number[] {
  if (events.length === 0) return [];
  const out: number[] = [];
  for (let ply = side === 'w' ? 0 : 1; ply < moveCount; ply += 2) if (ply >= events[0].ply) out.push(ply);
  return out;
}

/** Something worth looking at after a game: how the opening went, a mistake, or both at once. */
export interface Moment {
  /** The move it is about, counting from 0. The board shows the position before it. */
  ply: number;
  opening?: SparEvent;
  mistake?: Check;
}

/** The moments of a game, in order. A move that both left the lines and was a mistake is one moment. */
export function reviewMoments(events: SparEvent[], checks: Record<number, Check>): Moment[] {
  const moments: Moment[] = events.map((opening) => ({ ply: opening.ply, opening }));
  for (const [key, check] of Object.entries(checks)) {
    const level = levelOf(check);
    if (level !== 'mistake' && level !== 'blunder') continue;
    const ply = Number(key);
    const left = moments.find((m) => m.ply === ply && m.opening?.kind === 'left');
    if (left) left.mistake = check;
    else moments.push({ ply, mistake: check });
  }
  return moments.sort((a, b) => a.ply - b.ply || Number(!!b.opening) - Number(!!a.opening));
}

/** A finished game as PGN, to paste into another chess site or app. */
export function gamePgn({ side, opponent, moves, result, date }: { side: Side; opponent?: string; moves: { san: string }[]; result?: SparResult; date: Date }): string {
  const chess = new Chess();
  const them = opponent ? `OpeningForge (as ${opponent})` : 'OpeningForge';
  const score = !result ? '*' : result.outcome === 'draw' ? '1/2-1/2' : (result.outcome === 'win') === (side === 'w') ? '1-0' : '0-1';
  const pad = (n: number) => String(n).padStart(2, '0');
  chess.setHeader('Event', 'OpeningForge game');
  chess.setHeader('Date', `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`);
  chess.setHeader('White', side === 'w' ? 'Me' : them);
  chess.setHeader('Black', side === 'b' ? 'Me' : them);
  for (const m of moves) chess.move(m.san);
  chess.setHeader('Result', score);
  return chess.pgn({ maxWidth: 80 });
}
