import type { Repertoire } from './repertoire';

/** How many lines were drilled to the end on each day, by local date ("2026-12-28"). */
export type Practice = Record<string, number>;

export function dayKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The day `n` days from `d`, at noon, so that changes to and from summer time never skip a day. */
export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
}

export function countLine(p: Practice, now = new Date()): Practice {
  const key = dayKey(now);
  return { ...p, [key]: (p[key] ?? 0) + 1 };
}

/** Days in a row with a line drilled, up to today, or up to yesterday while today has none yet. */
export function streak(p: Practice, now = new Date()): number {
  let day = p[dayKey(now)] ? addDays(now, 0) : addDays(now, -1);
  let n = 0;
  for (; p[dayKey(day)]; day = addDays(day, -1)) n++;
  return n;
}

export interface Week {
  /** Monday to Sunday. */
  days: { key: string; lines: number; when: 'past' | 'today' | 'future' }[];
  lines: number;
  /** Lines drilled in the whole week before. */
  before: number;
}

export function weekOf(p: Practice, now = new Date()): Week {
  const today = (now.getDay() + 6) % 7;
  const on = (i: number) => dayKey(addDays(now, i - today));
  const days = Array.from({ length: 7 }, (_, i) => ({
    key: on(i),
    lines: p[on(i)] ?? 0,
    when: i < today ? ('past' as const) : i === today ? ('today' as const) : ('future' as const),
  }));
  const sum = (from: number) => Array.from({ length: 7 }, (_, i) => p[on(from + i)] ?? 0).reduce((a, b) => a + b, 0);
  return { days, lines: sum(0), before: sum(-7) };
}

/** What earlier versions of the app recorded: only the last time each line was drilled. */
export function practiceFrom(reps: Repertoire[]): Practice {
  return reps.flatMap((r) => Object.values(r.trained ?? {})).reduce((p, ms) => countLine(p, new Date(ms)), {} as Practice);
}

/** Puts two records of the same days together, as when restoring a backup. */
export function mergePractice(a: Practice, b: Practice): Practice {
  const out = { ...a };
  for (const [day, n] of Object.entries(b)) out[day] = Math.max(out[day] ?? 0, n);
  return out;
}
