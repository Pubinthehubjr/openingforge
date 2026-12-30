import { DrillLine, shuffled } from './drill';
import { Repertoire, isUserMove } from './repertoire';

/**
 * The 60-second race: play as many right moves from your lines as you can. A wrong one costs time and ends its line.
 */

export const RACE_MS = 60_000;
/** Taken off the clock for a wrong move. */
export const PENALTY_MS = 3_000;
/** The opponent answers this fast. */
export const REPLY_MS = 180;

/** The most right moves in one race, by what was raced: an opening's key, or ALL. */
export type RaceBests = Record<string, number>;
export const ALL = 'all';

/**
 * Lines to race through, in random order. The moves they all begin with are played already, or every line would start
 * with the same ones. It stops before the first of the user's own moves that any line still has to itself.
 */
export function raceLines(reps: Repertoire[], lines: DrillLine[], rand: () => number = Math.random): DrillLine[] {
  return shuffled(lines, rand).map((l) => {
    const rep = reps.find((r) => r.side === l.side)!;
    const same = lines.filter((x) => x.side === l.side);
    let shared = 0;
    if (same.length > 1) while (same.every((x) => x.path[shared] !== undefined && x.path[shared] === l.path[shared])) shared++;
    // Always leave a move to play, with the opponent's before it shown.
    const lastMine = l.path.reduce((at, id, i) => (isUserMove(rep, id) ? i : at), 0);
    return { ...l, from: 0, start: Math.max(0, Math.min(shared, lastMine) - 1) };
  });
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
