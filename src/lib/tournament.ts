import { addDays, dayKey } from './practice';

/** A tournament or match the user is getting ready for. */
export interface Tournament {
  name: string;
  /** Its first day, by local date ("2027-01-19"). */
  day: string;
}

/**
 * What the days before it are for:
 * - "build": there is time to learn something new, so gaps come first;
 * - "sharpen": drill what there is, and fix what goes wrong;
 * - "refresh": the last days. Nothing new, only keeping every line fresh.
 */
export type Phase = 'build' | 'sharpen' | 'refresh';

const SHARPEN_DAYS = 14;
const REFRESH_DAYS = 3;

/** A date at noon, so that changes to and from summer time never matter. */
export function dateOf(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

/** Days from one date to another: 0 on the day, negative once it has passed. */
export const daysUntil = (day: string, today: string) => Math.round((dateOf(day).getTime() - dateOf(today).getTime()) / 86_400_000);

/** Null once it has passed. */
export function phaseOf(t: Tournament | null | undefined, today: string): Phase | null {
  if (!t) return null;
  const days = daysUntil(t.day, today);
  return days < 0 ? null : days <= REFRESH_DAYS ? 'refresh' : days <= SHARPEN_DAYS ? 'sharpen' : 'build';
}

export function countdown(day: string, today: string): string {
  const days = daysUntil(day, today);
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days < 0 ? 'Finished' : `${days} days to go`;
}

/** The end of its first day: lines due by then are best seen before it. */
export const endOf = (day: string) => new Date(dateOf(day)).setHours(23, 59, 59, 999);

export function cleanTournament(data: unknown): Tournament | null {
  const t = data as Partial<Tournament> | null | undefined;
  if (typeof t?.name !== 'string' || typeof t.day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(t.day)) return null;
  return dayKey(dateOf(t.day)) === t.day ? { name: t.name, day: t.day } : null;
}

/** The days of a month as weeks from Monday to Sunday, with null for those outside it. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(year, month, 1, 12);
  const length = new Date(year, month + 1, 0, 12).getDate();
  const cells: (string | null)[] = Array.from({ length: (first.getDay() + 6) % 7 }, () => null);
  for (let i = 0; i < length; i++) cells.push(dayKey(addDays(first, i)));
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(7 * w, 7 * w + 7));
}
