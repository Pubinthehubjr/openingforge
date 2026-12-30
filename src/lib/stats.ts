import { DrillLine, dueLeaves, dueLines } from './drill';
import { OpeningGroup, openingGroups } from './groups';
import { ROOT_ID, Repertoire, countUserMoves } from './repertoire';

/** Rough time per move on a line, yours or the opponent's, for the "about N min" estimate. */
export const SECONDS_PER_MOVE = 2;

/** About how long drilling these lines takes, in minutes, at so many seconds a move. */
export function minutesFor(lines: DrillLine[], pace = SECONDS_PER_MOVE): number {
  if (lines.length === 0) return 0;
  return Math.max(1, Math.round((lines.reduce((n, l) => n + l.path.length, 0) * pace) / 60));
}

/** A move counts as learned once it has graduated past the learning steps (interval of a day or more). */
export function learnedCount(rep: Repertoire): number {
  return Object.values(rep.cards).filter((c) => c.interval >= 1).length;
}

export interface TrainingSummary {
  /** Lines due (see dueLines). */
  due: number;
  minutes: number;
  learned: number;
  total: number;
  /** Epoch ms of the next review when nothing is due, else null. */
  nextReview: number | null;
}

export function trainingSummary(reps: Repertoire[], now = Date.now()): TrainingSummary {
  const lines = reps.flatMap((rep) => dueLines(rep, now));
  const due = lines.length;
  const allDue = reps.flatMap((r) => Object.values(r.cards).map((c) => c.due));
  return {
    due,
    minutes: minutesFor(lines),
    learned: reps.reduce((n, r) => n + learnedCount(r), 0),
    total: reps.reduce((n, r) => n + countUserMoves(r), 0),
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
  /** How many of its lines are due. */
  due: number;
  /** When it was last trained, or null if it never was. */
  lastTrained: number | null;
}

/**
 * Every opening, the longest untrained first and those never trained before that. Openings share their
 * first moves, so practising a move only counts for an opening if no other opening has that move.
 */
export function trainRows(reps: Repertoire[], now = Date.now()): TrainRow[] {
  const groups = openingGroups(reps);
  const dueOf = new Map(reps.map((r) => [r.side, dueLeaves(r, now)]));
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
      return { opening, due: group.leaves.filter((l) => dueOf.get(group.side)!.has(l)).length, lastTrained: last || null };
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
