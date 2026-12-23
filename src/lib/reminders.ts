import { Repertoire } from './repertoire';
import { allLines, dueLines } from './drill';
import { minutesFor } from './stats';

/**
 * The daily reminder: at a time the user picks, "12 lines to review · about 4 min". Reminders are
 * worked out ahead from when each line falls due, so each shows the count for its day, and days with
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
 * The reminders for the next `days` days at the chosen time, counting the lines due by then (assuming
 * none are reviewed in between). Times already past today are skipped.
 */
export function planReminders(reps: Repertoire[], settings: ReminderSettings, now = new Date(), days = DAYS_AHEAD): PlannedReminder[] {
  if (!settings.enabled) return [];
  const sides = reps.map((rep) => ({ rep, lines: allLines(rep) }));
  const out: PlannedReminder[] = [];
  for (let d = 0; d <= days; d++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, settings.hour, settings.minute, 0, 0);
    if (at.getTime() <= now.getTime()) continue;
    if (out.length === days) break;
    const due = sides.flatMap(({ rep, lines }) => dueLines(rep, at.getTime(), lines));
    if (due.length === 0) continue;
    out.push({ date: at, due: due.length, ...reminderText(due.length, minutesFor(due)) });
  }
  return out;
}

export function reminderText(due: number, minutes: number): { title: string; body: string } {
  return {
    title: 'Time for your openings',
    body: `${due} ${due === 1 ? 'line' : 'lines'} to review · about ${minutes} min`,
  };
}

/** "6:00 pm" style, in the phone's own format. */
export function formatTime(hour: number, minute: number): string {
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
