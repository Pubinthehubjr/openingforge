import { DrillLine, allLines, dueLines, linesThrough } from './drill';
import { Departure, practisedSince } from './gameScan';
import { Repertoire, Side, isUserMove } from './repertoire';
import { isDue } from './srs';
import { minutesFor, trainRows } from './stats';
import type { Phase } from './tournament';
import { TROUBLE_DRILL, spotLines, troubleSpots } from './trouble';

/**
 * The day's plan: up to three things to do, picked from what the user most needs, to fit the time they
 * have. A task remembers which moves it is about, and whether it is done is read from the repertoires,
 * so it counts however the user gets it done.
 */

export interface PlanTask {
  /**
   * - "missed": moves missed in recent games;
   * - "trouble": moves that keep going wrong in drills;
   * - "due": lines due for review;
   * - "gap": a common move with no answer yet;
   * - "refresh": before a tournament, lines that would fall due by the day;
   * - "opening": with nothing more pressing, the opening left alone the longest.
   */
  kind: 'missed' | 'trouble' | 'due' | 'gap' | 'refresh' | 'opening';
  /** Positions for "missed" and "gap", the user's moves for "trouble", the ends of lines for the rest. */
  targets: { side: Side; id: string }[];
  /** For "gap": the opponent's move to answer, if that is what is missing. */
  uci?: string;
  /** The opening or gap it is about. */
  about?: string;
  minutes: number;
  /** Epoch ms. Only what is done after this counts. */
  since: number;
}

export interface Plan {
  /** Local date. */
  day: string;
  minutes: number;
  /** Why it is that long. */
  reason?: string;
  /** The settings it was made for: with others, it is made again. */
  madeFor?: string;
  tasks: PlanTask[];
}

export interface NextGap {
  side: Side;
  nodeId: string;
  uci?: string;
  title: string;
}

export const MAX_TASKS = 3;
const MISSED_MINUTES = 0.5;
const TROUBLE_MINUTES = 0.3;
const GAP_MINUTES = 2;
const MAX_MISSED = 5;
const SPARE_MINUTES = 3;
const MAX_LINES = 30;

const repOf = (reps: Repertoire[], side: Side) => reps.find((r) => r.side === side);
const leafOf = (l: DrillLine) => l.path[l.path.length - 1];
const answersAt = (rep: Repertoire, id: string) => (rep.nodes[id]?.children ?? []).filter((c) => isUserMove(rep, c));

/** As many of these lines as fit in the time, and at least one. */
function fitting(lines: DrillLine[], minutes: number, pace?: number): DrillLine[] {
  let n = Math.min(1, lines.length);
  while (n < Math.min(lines.length, MAX_LINES) && minutesFor(lines.slice(0, n + 1), pace) <= minutes) n++;
  return lines.slice(0, n);
}

const ends = (lines: DrillLine[]) => lines.map((l) => ({ side: l.side, id: leafOf(l) }));

/**
 * Picks the day's tasks. `keep` are tasks already begun, for when the user changes how long they have:
 * they stay, and the rest of the time is filled again. Before a tournament, `phase` says what matters most and
 * `by` is when it starts.
 */
export function makeTasks(
  reps: Repertoire[],
  opts: { minutes: number; departures?: Departure[]; gap?: NextGap | null; keep?: PlanTask[]; now?: number; phase?: Phase | null; by?: number; pace?: number },
): PlanTask[] {
  const { minutes, departures = [], gap, keep = [], now = Date.now(), phase = null, by, pace } = opts;
  const tasks = [...keep];
  let left = minutes - keep.reduce((n, t) => n + t.minutes, 0);
  const room = (kind: PlanTask['kind']) => tasks.length < MAX_TASKS && !tasks.some((t) => t.kind === kind) && (left > 0 || tasks.length === 0);
  const add = (task: Omit<PlanTask, 'since'>) => {
    tasks.push({ ...task, since: now });
    left -= task.minutes;
  };

  const missed = departures.filter((d) => {
    const rep = repOf(reps, d.side);
    return d.by === 'you' && rep && answersAt(rep, d.nodeId).length > 0 && !practisedSince(rep, d);
  });
  if (room('missed') && missed.length) {
    const some = missed.slice(0, Math.min(MAX_MISSED, Math.max(1, Math.floor(left / 2 / MISSED_MINUTES))));
    const openings = new Set(some.map((d) => d.opening));
    add({
      kind: 'missed',
      targets: some.map((d) => ({ side: d.side, id: d.nodeId })),
      about: openings.size === 1 ? some[0].opening : undefined,
      minutes: Math.max(1, Math.round(some.length * MISSED_MINUTES)),
    });
  }

  const addGap = () => {
    if (!gap || phase === 'refresh' || !room('gap') || (left < GAP_MINUTES && tasks.length > 0)) return;
    add({ kind: 'gap', targets: [{ side: gap.side, id: gap.nodeId }], uci: gap.uci, about: gap.title, minutes: GAP_MINUTES });
  };
  // With weeks to go, learning something new is worth more than anything but the mistakes already made.
  if (phase === 'build') addGap();

  const already = new Set(tasks.flatMap((t) => (t.kind === 'missed' ? t.targets.flatMap(({ side, id }) => answersAt(repOf(reps, side)!, id).map((c) => side + c)) : [])));
  const spots = troubleSpots(reps).filter((s) => !already.has(s.side + s.nodeId));
  if (room('trouble') && spots.length) {
    const some = spots.slice(0, Math.min(TROUBLE_DRILL, Math.max(1, Math.floor((left * 0.4) / TROUBLE_MINUTES))));
    add({
      kind: 'trouble',
      targets: some.map((s) => ({ side: s.side, id: s.nodeId })),
      minutes: Math.max(1, Math.round(some.length * TROUBLE_MINUTES)),
    });
  }

  // The most overdue lines first.
  const due = reps
    .flatMap((rep) =>
      dueLines(rep, now).map((line) => ({ line, at: Math.min(...line.path.filter((id) => isUserMove(rep, id)).map((id) => rep.cards[id]?.due ?? now)) })),
    )
    .sort((a, b) => a.at - b.at)
    .map((d) => d.line);
  if (room('due') && due.length) {
    const some = fitting(due, left - (gap && phase !== 'refresh' && !tasks.some((t) => t.kind === 'gap') && tasks.length < MAX_TASKS - 1 && left >= 5 ? GAP_MINUTES : 0), pace);
    add({ kind: 'due', targets: ends(some), minutes: minutesFor(some, pace) });
  }

  addGap();

  if (phase === 'refresh' && by && room('refresh')) {
    const dueNow = new Set(due.map((l) => l.side + leafOf(l)));
    const soon = reps.flatMap((rep) => dueLines(rep, by)).filter((l) => !dueNow.has(l.side + leafOf(l)));
    if (soon.length) {
      const some = fitting(soon, left, pace);
      add({ kind: 'refresh', targets: ends(some), minutes: minutesFor(some, pace) });
    }
  }

  // With time to spare, or nothing else to do, lines that are not due yet.
  if (room('opening') && (left >= SPARE_MINUTES || !tasks.some((t) => t.kind === 'due' || t.kind === 'refresh'))) {
    const taken = new Set(tasks.filter((t) => t.kind === 'due' || t.kind === 'refresh').flatMap((t) => t.targets.map((x) => x.side + x.id)));
    for (const { opening } of trainRows(reps, now)) {
      const lines = allLines(opening.view).filter((l) => !taken.has(l.side + leafOf(l)));
      if (lines.length === 0) continue;
      const some = fitting(lines, Math.min(left, 10), pace);
      add({ kind: 'opening', targets: ends(some), about: opening.title, minutes: minutesFor(some, pace) });
      break;
    }
  }
  return tasks;
}

/** The targets of a task still to do. Any the user has deleted since are left out. */
export function remaining(task: PlanTask, reps: Repertoire[], now = Date.now()): PlanTask['targets'] {
  return task.targets.filter(({ side, id }) => {
    const rep = repOf(reps, side);
    const node = rep?.nodes[id];
    if (!rep || !node) return false;
    const reviewed = (move: string) => (rep.cards[move]?.lastReviewed ?? 0) >= task.since;
    switch (task.kind) {
      case 'missed': {
        const answers = answersAt(rep, id);
        return answers.length > 0 && !answers.some(reviewed);
      }
      case 'trouble':
        return !reviewed(id);
      case 'gap': {
        const reply = task.uci ? node.children.find((c) => rep.nodes[c].uci === task.uci) : id;
        return !reply || rep.nodes[reply].children.length === 0;
      }
      default: {
        if ((rep.trained?.[id] ?? 0) >= task.since) return false;
        if (task.kind !== 'due') return true;
        // Its due moves may have been drilled on another line that has them.
        const line = allLines(rep).find((l) => leafOf(l) === id);
        return !!line && line.path.some((m) => isUserMove(rep, m) && isDue(rep.cards[m], now));
      }
    }
  });
}

/** The drill for what is left of a task, or nothing for a gap, which is filled in the editor. */
export function taskLines(task: PlanTask, reps: Repertoire[], now = Date.now()): DrillLine[] {
  const left = remaining(task, reps, now);
  if (task.kind === 'gap') return [];
  if (task.kind === 'trouble') return spotLines(reps, left.map(({ side, id }) => ({ side, nodeId: id })));
  return reps.flatMap((rep) => {
    const ids = left.filter((t) => t.side === rep.side).map((t) => t.id);
    if (task.kind === 'missed') return linesThrough(rep, ids);
    const wanted = new Set(ids);
    return allLines(rep).filter((l) => wanted.has(leafOf(l)));
  });
}

/** A task in a few words. */
export function taskTitle(task: PlanTask): string {
  const n = task.targets.length;
  const count = (one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  switch (task.kind) {
    case 'missed':
      return `Drill ${count('move', 'moves')} you missed in your games`;
    case 'trouble':
      return `Drill ${count('trouble spot', 'trouble spots')}`;
    case 'due':
      return `Review ${count('line', 'lines')}`;
    case 'gap':
      return 'Fill your next gap';
    case 'refresh':
      return `Refresh ${count('line', 'lines')} before your tournament`;
    case 'opening':
      return `Drill ${count('line', 'lines')} you haven't seen lately`;
  }
}
