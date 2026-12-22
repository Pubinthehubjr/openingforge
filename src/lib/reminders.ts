import { Repertoire } from './repertoire';
import { SECONDS_PER_MOVE } from './stats';

/**
 * The daily reminder: at a time the user picks, "12 moves to review · about 2 min". Reminders are
 * worked out ahead from when each move falls due, so each shows the count for its day, and days with
 * nothing due get none. They are planned again whenever the repertoires change or the app opens.
 */

export interface ReminderSettings {
  enabled: boolean;
  /** Time of day, 24-hour clock, local time. */
  hour: number;
  minute: number;
}

export const DEFAULT_REMINDER: ReminderSettings = { enabled: false, hour: 18, minute: 0 };

/** How many days of reminders are planned at a time. */
export const DAYS_AHEAD = 7;

export interface PlannedReminder {
  date: Date;
  due: number;
  title: string;
  body: string;
}

/**
 * The reminders for the next `days` days at the chosen time, counting the moves due by then (assuming
 * none are reviewed in between). Times already past today are skipped.
 */
export function planReminders(reps: Repertoire[], settings: ReminderSettings, now = new Date(), days = DAYS_AHEAD): PlannedReminder[] {
  if (!settings.enabled) return [];
  const dues = reps.flatMap((r) => Object.values(r.cards).map((c) => c.due));
  const out: PlannedReminder[] = [];
  for (let d = 0; d <= days; d++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, settings.hour, settings.minute, 0, 0);
    if (at.getTime() <= now.getTime()) continue;
    if (out.length === days) break;
    const due = dues.filter((t) => t <= at.getTime()).length;
    if (due === 0) continue;
    out.push({ date: at, due, ...reminderText(due) });
  }
  return out;
}

export function reminderText(due: number): { title: string; body: string } {
  const minutes = Math.max(1, Math.round((due * SECONDS_PER_MOVE) / 60));
  return {
    title: 'Time for your openings',
    body: `${due} ${due === 1 ? 'move' : 'moves'} to review · about ${minutes} min`,
  };
}

/** "6:00 pm" style, in the phone's own format. */
export function formatTime(hour: number, minute: number): string {
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
