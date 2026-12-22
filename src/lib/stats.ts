import { ROOT_ID, Repertoire, countUserMoves } from './repertoire';
import { dueCount } from './srs';

/** Rough time per reviewed move, for the "about N min" estimate. */
export const SECONDS_PER_MOVE = 8;

/** A move counts as learned once it has graduated past the learning steps (interval of a day or more). */
export function learnedCount(rep: Repertoire): number {
  return Object.values(rep.cards).filter((c) => c.interval >= 1).length;
}

export interface TrainingSummary {
  due: number;
  minutes: number;
  learned: number;
  total: number;
  /** Repertoires (or groups) with moves due, most due first. */
  dueRepertoires: { rep: Repertoire; due: number }[];
  /** Epoch ms of the next review when nothing is due, else null. */
  nextReview: number | null;
}

/**
 * Totals come from `reps`; `groups` (by default the same) are what "due" is listed by, such as the
 * opening groups of each side, which can share moves.
 */
export function trainingSummary(reps: Repertoire[], now = Date.now(), groups: Repertoire[] = reps): TrainingSummary {
  const dueRepertoires = groups
    .map((rep) => ({ rep, due: dueCount(rep, now) }))
    .filter((r) => r.due > 0)
    .sort((a, b) => b.due - a.due || a.rep.name.localeCompare(b.rep.name));
  const due = dueRepertoires.reduce((n, r) => n + r.due, 0);
  const allDue = reps.flatMap((r) => Object.values(r.cards).map((c) => c.due));
  return {
    due,
    minutes: due === 0 ? 0 : Math.max(1, Math.round((due * SECONDS_PER_MOVE) / 60)),
    learned: reps.reduce((n, r) => n + learnedCount(r), 0),
    total: reps.reduce((n, r) => n + countUserMoves(r), 0),
    dueRepertoires,
    nextReview: due === 0 && allDue.length > 0 ? Math.min(...allDue) : null,
  };
}

/** The position after following the main line for up to `maxPlies` moves: the picture for a repertoire card. */
export function mainLineFen(rep: Repertoire, maxPlies = 8): string {
  let node = rep.nodes[ROOT_ID];
  for (let i = 0; i < maxPlies && node.children.length > 0; i++) node = rep.nodes[node.children[0]];
  return node.fen;
}

/** "in 5 min", "in 3 h", "tomorrow", "in 4 days". */
export function relativeTime(ms: number, now = Date.now()): string {
  const mins = Math.max(1, Math.round((ms - now) / 60000));
  if (mins < 60) return `in ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `in ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}
