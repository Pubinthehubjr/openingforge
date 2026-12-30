import { shuffled } from './drill';
import { positionKey } from './lichess';
import { Repertoire, Side, pathTo, turnOf } from './repertoire';

/** The 60-second race: one position after another from your lines, and any move you have saved there is right. */

export const RACE_MS = 60_000;

/** The most right answers in one race, by what was raced (see raceKey). */
export type RaceBests = Record<string, number>;
export const ALL = 'all';

/** Scores from before races were single positions have no prefix. They can't be compared, so they are left alone. */
export const raceKey = (id: string) => `positions:${id}`;

export interface RacePosition {
  side: Side;
  /** The saved position's id. */
  at: string;
  fen: string;
  /** The moves up to it. */
  path: { san: string; uci: string }[];
  /** The user's moves here, the first being their main one. */
  answers: { san: string; uci: string }[];
}

/** One answer in a race. */
export interface RaceAnswer {
  position: RacePosition;
  san: string;
  right: boolean;
}

/**
 * Every position where the user has a move saved, or only those on some lines (see Group.nodes). A position reached
 * in several ways is one position, and a move saved after any of them is right.
 */
export function racePositions(rep: Repertoire, within?: Set<string>): RacePosition[] {
  const found = new Map<string, { at?: string; answers: Map<string, { san: string; uci: string }> }>();
  // Moves on the lines being raced come first: they are the ones to show.
  for (const own of within ? [true, false] : [true]) {
    for (const n of Object.values(rep.nodes)) {
      if (n.children.length === 0 || turnOf(n.fen) !== rep.side) continue;
      const moves = n.children.filter((c) => !within || within.has(c) === own);
      if (moves.length === 0) continue;
      const key = positionKey(n.fen);
      let p = found.get(key);
      if (!p) found.set(key, (p = { answers: new Map() }));
      if (own) p.at ??= n.id;
      for (const c of moves) {
        const { san, uci } = rep.nodes[c];
        if (!p.answers.has(uci)) p.answers.set(uci, { san, uci });
      }
    }
  }
  return [...found.values()].flatMap(({ at, answers }) =>
    at ? [{ side: rep.side, at, fen: rep.nodes[at].fen, path: pathTo(rep, at).map(({ san, uci }) => ({ san, uci })), answers: [...answers.values()] }] : [],
  );
}

/** The positions in a new random order, not starting with the one just played. */
export function raceOrder(positions: RacePosition[], last?: RacePosition, rand: () => number = Math.random): RacePosition[] {
  const order = shuffled(positions, rand);
  if (order.length > 1 && order[0] === last) order.push(order.shift()!);
  return order;
}

/** Keeps the better of two records, as when restoring a backup. */
export function mergeBests(a: RaceBests, b: RaceBests): RaceBests {
  const out = { ...a };
  for (const [k, n] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, n);
  return out;
}

export function cleanBests(data: unknown): RaceBests {
  if (typeof data !== 'object' || data === null) return {};
  return Object.fromEntries(Object.entries(data).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isInteger(e[1]) && e[1] > 0));
}
