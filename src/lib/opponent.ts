import { Chess } from 'chess.js';
import { Departure, scanGames } from './gameScan';
import { PlayedGame, positionKey } from './lichess';
import { ROOT_ID, Repertoire, START_FEN, Side } from './repertoire';

/** What one real player plays, worked out from their games, for sparring against them. */

/** How often they chose each move (UCI), by position. */
export type Habits = Map<string, Map<string, number>>;

const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');

/** Their moves as one colour. Positions are compared, so another move order counts too. */
export function habitsOf(games: PlayedGame[], side: Side): Habits {
  const out: Habits = new Map();
  for (const g of games) {
    if (g.side !== side) continue;
    for (let ply = side === 'w' ? 0 : 1; ply < g.ucis.length; ply += 2) {
      let moves = out.get(g.keys[ply]);
      if (!moves) out.set(g.keys[ply], (moves = new Map()));
      moves.set(g.ucis[ply], (moves.get(g.ucis[ply]) ?? 0) + 1);
    }
  }
  return out;
}

/** One of the moves they have played here, as often as they play it. Undefined if they have never been here. */
export function habitMove(habits: Habits, fen: string, rand: () => number): string | undefined {
  const moves = habits.get(positionKey(fen));
  if (!moves) return undefined;
  let r = rand() * [...moves.values()].reduce((a, b) => a + b, 0);
  for (const [uci, n] of moves) {
    r -= n;
    if (r < 0) return uci;
  }
  return [...moves.keys()][0];
}

/** Their usual rating: the middle one of their latest games. */
export function usualRating(games: PlayedGame[]): number | null {
  const ratings = games
    .slice(0, 20)
    .flatMap((g) => g.rating ?? [])
    .sort((a, b) => a - b);
  return ratings.length ? ratings[Math.floor(ratings.length / 2)] : null;
}

export interface Choice {
  san: string;
  games: number;
  /** Of their games that got here, 0 to 1. */
  share: number;
}

/** What they usually play in a position, most often first. */
export function usualMoves(habits: Habits, fen: string, max = 3): Choice[] {
  const moves = habits.get(positionKey(fen));
  if (!moves) return [];
  const total = [...moves.values()].reduce((a, b) => a + b, 0);
  return [...moves]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([uci, games]) => ({
      san: new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san,
      games,
      share: games / total,
    }));
}

export interface Scouting {
  /** As White: how they start. */
  opens: Choice[];
  /** As Black: how they answer each first move the user has saved. */
  answers: { to: string; choices: Choice[] }[];
  /** Their moves that the user's lines have no answer to, the most repeated first. */
  unready: Departure[];
}

/** What to know about them before playing them with these lines. */
export function scout(games: PlayedGame[], reps: Repertoire[]): Scouting {
  const asBlack = habitsOf(games, 'b');
  const white = reps.find((r) => r.side === 'w');
  // Seen from the other side of the board, their games are games the user might have played.
  const mine = games.map((g) => ({ ...g, side: other(g.side) }));
  return {
    opens: usualMoves(habitsOf(games, 'w'), START_FEN),
    answers: (white?.nodes[ROOT_ID].children ?? [])
      .map((c) => white!.nodes[c])
      .map((n) => ({ to: n.san, choices: usualMoves(asBlack, n.fen) }))
      .filter((a) => a.choices.length > 0),
    unready: scanGames(reps, mine).departures.filter((d) => d.by === 'opponent'),
  };
}
