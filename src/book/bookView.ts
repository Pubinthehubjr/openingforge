import { Chess } from 'chess.js';
import type { BookMove } from './appBook';

/** Whose games to count: everyone, or players averaging 2000+. */
export type Pool = 'all' | 'strong';

export interface BookRow {
  uci: string;
  san: string;
  games: number;
  /** Share of the games in this position that went on with this move, 0 to 1. */
  share: number;
  /** Results after this move, as shares of its games. */
  white: number;
  draws: number;
  black: number;
  /**
   * For the opponent's moves: you would meet this move in about 1 of every `oneIn` games played with
   * this repertoire, counting only the opponent's choices on the way here. Null for your own moves, or
   * if an earlier position on the line is not in the book.
   */
  oneIn: number | null;
}

export interface BookView {
  /** Games that reached this position, in the chosen pool. */
  games: number;
  rows: BookRow[];
}

/** One position on the line from the start: its FEN, and the move played from it (none for the last). */
export interface PathStep {
  fen: string;
  uci?: string;
}

type Lookup = (fen: string) => BookMove[] | null | undefined;

const sideToMove = (fen: string) => fen.split(' ')[1] as 'w' | 'b';
const gamesOf = (m: BookMove, pool: Pool) => m[pool].games;

/**
 * Chance of reaching the last position of `path` in a game played with this repertoire: the product of
 * how often the opponent chose each of their moves on the way. Your own moves count as certain. Null if
 * any position the opponent moved from is not in the book, or the opponent's move is not in it.
 */
export function reachChance(lookup: Lookup, path: PathStep[], userSide: 'w' | 'b', pool: Pool): number | null {
  let p = 1;
  for (const step of path) {
    if (!step.uci || sideToMove(step.fen) === userSide) continue;
    const moves = lookup(step.fen);
    if (!moves) return null;
    const total = moves.reduce((t, m) => t + gamesOf(m, pool), 0);
    const played = moves.find((m) => m.uci === step.uci);
    if (!played || total === 0) return null;
    p *= gamesOf(played, pool) / total;
  }
  return p;
}

/**
 * The book's moves for the last position of `path`, most played first in the chosen pool, or null if
 * the position is not in the book. Moves no game in the pool played are left out.
 */
export function bookView(lookup: Lookup, path: PathStep[], userSide: 'w' | 'b', pool: Pool): BookView | null {
  const here = path[path.length - 1].fen;
  const moves = lookup(here);
  if (!moves) return null;
  const games = moves.reduce((t, m) => t + gamesOf(m, pool), 0);
  const opponentToMove = sideToMove(here) !== userSide;
  const reach = opponentToMove ? reachChance(lookup, path, userSide, pool) : null;
  const rows = moves
    .filter((m) => gamesOf(m, pool) > 0)
    .sort((a, b) => gamesOf(b, pool) - gamesOf(a, pool))
    .map((m): BookRow => {
      const r = m[pool];
      const share = r.games / games;
      const chance = reach === null ? 0 : reach * share;
      return {
        uci: m.uci,
        san: sanOf(here, m.uci),
        games: r.games,
        share,
        white: r.white / r.games,
        draws: r.draws / r.games,
        black: r.black / r.games,
        oneIn: chance > 0 ? Math.max(1, Math.round(1 / chance)) : null,
      };
    });
  return { games, rows };
}

function sanOf(fen: string, uci: string): string {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return uci; // Cannot happen for a book built from real games; show the raw move rather than fail.
  }
}

/** The user's score with a move: their wins plus half the draws, 0 to 1. */
export function scoreFor(row: Pick<BookRow, 'white' | 'draws' | 'black'>, side: 'w' | 'b'): number {
  return (side === 'w' ? row.white : row.black) + row.draws / 2;
}

/** How a score reads: near level is "even", and so is one from too few games to tell. */
export function scoreTone(score: number, games: number): 'good' | 'even' | 'bad' {
  if (games < 50) return 'even';
  const pct = Math.round(score * 100);
  return pct >= 53 ? 'good' : pct <= 47 ? 'bad' : 'even';
}

/** "1 in 3", "1 in 1,200", "1 in 15K"... */
export function formatOneIn(n: number): string {
  if (n < 10_000) return `1 in ${n.toLocaleString('en-US')}`;
  if (n < 1_000_000) return `1 in ${Math.round(n / 1000)}K`;
  return '1 in 1M+';
}

/** "812", "15K", "3.4M" */
export function formatGames(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${n < 10_000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') : Math.round(n / 1000)}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}
