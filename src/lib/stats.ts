import type { OpeningGroup } from './groups';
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

/** Notes that a line was drilled to its end. */
export function recordTrained(rep: Repertoire, leafId: string, now = Date.now()): Repertoire {
  return rep.nodes[leafId] ? { ...rep, trained: { ...rep.trained, [leafId]: now } } : rep;
}

export interface TrainRow {
  opening: OpeningGroup;
  due: number;
  /** When it was last trained, or null if it never was. */
  lastTrained: number | null;
}

/**
 * Every opening, the longest untrained first and those never trained before that. Openings share their
 * first moves, so practising a move only counts for an opening if no other opening has that move.
 */
export function trainRows(groups: OpeningGroup[], now = Date.now()): TrainRow[] {
  const uses = new Map<string, number>();
  for (const { group } of groups) for (const id of group.nodes) uses.set(`${group.side}${id}`, (uses.get(`${group.side}${id}`) ?? 0) + 1);
  return groups
    .map((opening): TrainRow => {
      const { group, view } = opening;
      let last = 0;
      for (const id of group.nodes) {
        if (uses.get(`${group.side}${id}`) !== 1) continue;
        last = Math.max(last, view.trained?.[id] ?? 0, view.cards[id]?.lastReviewed ?? 0);
      }
      return { opening, due: dueCount(view, now), lastTrained: last || null };
    })
    .sort((a, b) => (a.lastTrained ?? 0) - (b.lastTrained ?? 0) || b.due - a.due || a.opening.group.name.localeCompare(b.opening.group.name));
}

/** "Today", "Yesterday", "5 days ago" or "Never", by calendar day. */
export function trainedLabel(ms: number | null, now = Date.now()): string {
  if (ms === null) return 'Never';
  const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.max(0, Math.round((midnight(now) - midnight(ms)) / 86_400_000));
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
}
