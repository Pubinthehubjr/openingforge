import type { PlayedGame } from './lichess';
import { addDays, dayKey } from './practice';

/** What the user did each day: time in the app, which it counts itself, and what they add by hand. */

/** The parts of the app whose time is counted. */
export type Timed = 'drill' | 'repertoire' | 'play';

export interface DayActivity {
  /** Seconds. */
  drill?: number;
  repertoire?: number;
  play?: number;
  /** Added by hand: games and puzzles from places the app can't read. */
  rapid?: number;
  blitz?: number;
  puzzles?: number;
  puzzleMinutes?: number;
}

/** By local date ("2026-12-28"). */
export type Activity = Record<string, DayActivity>;

const FIELDS = ['drill', 'repertoire', 'play', 'rapid', 'blitz', 'puzzles', 'puzzleMinutes'] as const;
export type ByHand = 'rapid' | 'blitz' | 'puzzles' | 'puzzleMinutes';

/** With no touch for this long, the user has probably put the phone down: time past it isn't counted. */
export const IDLE_MS = 90_000;

/** How much of the time between two touches to count, in seconds. */
export const countedSeconds = (from: number, to: number) => Math.max(0, Math.min(to - from, IDLE_MS)) / 1000;

export function addTo(a: Activity, day: string, field: keyof DayActivity, amount: number): Activity {
  const value = Math.max(0, (a[day]?.[field] ?? 0) + amount);
  return { ...a, [day]: { ...a[day], [field]: value } };
}

/** Puts two records of the same days together, as when restoring a backup. */
export function mergeActivity(a: Activity, b: Activity): Activity {
  const out = { ...a };
  for (const [day, d] of Object.entries(b)) {
    const merged: DayActivity = { ...out[day] };
    for (const f of FIELDS) if (d[f]) merged[f] = Math.max(merged[f] ?? 0, d[f]);
    out[day] = merged;
  }
  return out;
}

/** Reads a record from a backup, leaving out anything that makes no sense. */
export function cleanActivity(data: unknown): Activity {
  const out: Activity = {};
  if (typeof data !== 'object' || data === null) return out;
  for (const [day, d] of Object.entries(data)) {
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || typeof d !== 'object' || d === null) continue;
    const kept: DayActivity = {};
    for (const f of FIELDS) {
      const v = (d as Record<string, unknown>)[f];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) kept[f] = v;
    }
    if (Object.keys(kept).length) out[day] = kept;
  }
  return out;
}

export interface Totals {
  /** Seconds. */
  drill: number;
  repertoire: number;
  play: number;
  rapid: { games: number; seconds: number };
  blitz: { games: number; seconds: number };
  puzzles: { count: number; seconds: number };
  /** Everything with a known time, in seconds. */
  total: number;
}

export interface ActivityWeek extends Totals {
  /** Monday to Sunday. */
  days: { key: string; seconds: number; when: 'past' | 'today' | 'future' }[];
}

/** Rapid also stands for classical, and blitz for bullet. Correspondence games run for days, so they are left out. */
function speedOf(g: PlayedGame): 'rapid' | 'blitz' | null {
  if (g.speed === 'rapid' || g.speed === 'classical') return 'rapid';
  return g.speed === 'blitz' || g.speed === 'bullet' ? 'blitz' : null;
}

/** The activity of a set of days. `puzzles` is how many were done on Lichess, by day. */
export function totalsFor(keys: string[], activity: Activity, games: PlayedGame[], puzzles: Record<string, number>): Totals {
  const t: Totals = {
    drill: 0,
    repertoire: 0,
    play: 0,
    rapid: { games: 0, seconds: 0 },
    blitz: { games: 0, seconds: 0 },
    puzzles: { count: 0, seconds: 0 },
    total: 0,
  };
  const wanted = new Set(keys);
  for (const key of keys) {
    const d = activity[key] ?? {};
    t.drill += d.drill ?? 0;
    t.repertoire += d.repertoire ?? 0;
    t.play += d.play ?? 0;
    t.rapid.games += d.rapid ?? 0;
    t.blitz.games += d.blitz ?? 0;
    t.puzzles.count += (d.puzzles ?? 0) + (puzzles[key] ?? 0);
    t.puzzles.seconds += (d.puzzleMinutes ?? 0) * 60;
  }
  for (const g of games) {
    const speed = speedOf(g);
    if (!speed || !wanted.has(dayKey(new Date(g.playedAt)))) continue;
    t[speed].games++;
    t[speed].seconds += g.seconds ?? 0;
  }
  t.total = t.drill + t.repertoire + t.play + t.rapid.seconds + t.blitz.seconds + t.puzzles.seconds;
  return t;
}

/** The week `now` is in, or another one: -1 is the week before. */
export function activityWeek(activity: Activity, games: PlayedGame[], puzzles: Record<string, number>, now = new Date(), week = 0): ActivityWeek {
  const today = (now.getDay() + 6) % 7;
  const keys = Array.from({ length: 7 }, (_, i) => dayKey(addDays(now, i - today + 7 * week)));
  const thisDay = dayKey(now);
  return {
    ...totalsFor(keys, activity, games, puzzles),
    days: keys.map((key) => ({
      key,
      seconds: totalsFor([key], activity, games, puzzles).total,
      when: key < thisDay ? ('past' as const) : key === thisDay ? ('today' as const) : ('future' as const),
    })),
  };
}

/** "45 min" or "1 h 20 min". */
export function duration(seconds: number): string {
  const min = Math.round(seconds / 60);
  if (min < 60) return `${min} min`;
  return min % 60 === 0 ? `${min / 60} h` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

/** "adaptive" goals follow the work and the user's habits (see dailyGoal.ts); "fixed" ones never change. */
export type GoalMode = 'adaptive' | 'fixed';

/** What to aim for. */
export interface Goals {
  /** The most minutes to plan for in a day. */
  minutes: number;
  /** Whether the app decides how much of that to ask for. Null until the user has chosen. */
  mode: GoalMode | null;
  /** Days a week with a line drilled. This and the next are the user's own, for a fixed goal. */
  days: number;
  /** Rapid games a week. */
  games: number;
}

export const LIMITS = [5, 10, 15, 20, 30, 45, 60] as const;
export const DEFAULT_GOALS: Goals = { minutes: 15, mode: null, days: 4, games: 3 };

export function cleanGoals(data: unknown): Goals {
  const d = (typeof data === 'object' && data !== null ? data : {}) as Partial<Record<keyof Goals, unknown>>;
  const whole = (v: unknown, min: number, max: number, or: number) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : or);
  return {
    minutes: (LIMITS as readonly unknown[]).includes(d.minutes) ? (d.minutes as number) : DEFAULT_GOALS.minutes,
    mode: d.mode === 'adaptive' || d.mode === 'fixed' ? d.mode : null,
    days: whole(d.days, 1, 7, DEFAULT_GOALS.days),
    games: whole(d.games, 0, 50, DEFAULT_GOALS.games),
  };
}
