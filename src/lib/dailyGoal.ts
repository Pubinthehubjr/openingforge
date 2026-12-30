import type { Activity } from './activity';
import { DrillLine, allLines, dueLines } from './drill';
import { Practice, addDays, dayKey, weekOf } from './practice';
import { Repertoire, isUserMove } from './repertoire';
import { SECONDS_PER_MOVE, minutesFor } from './stats';
import { dateOf, daysUntil, phaseOf, Tournament } from './tournament';
import { troubleSpots } from './trouble';

/**
 * Decides how long the day's plan is. The user sets the most time they want to spend; the rest follows from what
 * there is to do and how they have been getting on. Keeping the habit going comes before getting through more.
 */

/** How one day's plan went. */
export interface PlanDay {
  minutes: number;
  done?: boolean;
  /** What they were thought able to do, when there was less than that to be done. */
  able?: number;
  /** The user asked for less (-1) or more (1) that day. */
  nudge?: -1 | 1;
}

/** By local date. */
export type PlanDays = Record<string, PlanDay>;

export interface DailyGoal {
  minutes: number;
  /** How much they seem able to do in a day, whatever there is to do. */
  able: number;
  /** Why, in a sentence or two. */
  reason: string;
  /** With this many reviews waiting, nothing new is suggested until they are done. */
  behind: boolean;
}

export interface GoalInputs {
  today: string;
  now: number;
  limit: number;
  /** "fixed" always aims for the limit. */
  mode: 'fixed' | 'adaptive';
  reps: Repertoire[];
  activity: Activity;
  practice: Practice;
  days: PlanDays;
  /** Moves missed in recent games and not practised since. */
  missed: number;
  tournament: Tournament | null;
  nudge?: -1 | 1;
}

const LEAST = 5;
/** What a new user is asked for, until there are days to go by. */
const START = 10;
const RECENT = 7;
/** After this many finished plans in a row, the next day is lighter. */
const BUSY = 6;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const before = (today: string, n: number) => dayKey(addDays(dateOf(today), -n));

/** Seconds the user takes per move, from their last two weeks, or the usual figure until there is enough to go by. */
export function paceOf(reps: Repertoire[], activity: Activity, practice: Practice, today: string): number {
  let seconds = 0;
  let lines = 0;
  for (let i = 0; i < 14; i++) {
    const day = before(today, i);
    // Days from before the app timed drills have lines but no time.
    if (!activity[day]?.drill || !practice[day]) continue;
    seconds += activity[day].drill;
    lines += practice[day];
  }
  const all = reps.flatMap(allLines);
  if (lines < 20 || all.length === 0) return SECONDS_PER_MOVE;
  const length = all.reduce((n, l) => n + l.path.length, 0) / all.length;
  return Math.max(1, Math.min(6, seconds / (lines * length)));
}

/** Lines due that have been learned before, and those that are still new. */
function waiting(reps: Repertoire[], now: number): { reviews: DrillLine[]; fresh: DrillLine[] } {
  const reviews: DrillLine[] = [];
  const fresh: DrillLine[] = [];
  for (const rep of reps) {
    for (const l of dueLines(rep, now)) {
      const last = l.path.filter((id) => isUserMove(rep, id)).pop()!;
      (rep.cards[last]?.lastReviewed ? reviews : fresh).push(l);
    }
  }
  return { reviews, fresh };
}

/** Finished plans in a row up to yesterday. */
function busyRun(days: PlanDays, today: string): number {
  let n = 0;
  while (days[before(today, n + 1)]?.done) n++;
  return n;
}

export function dailyGoal(input: GoalInputs): DailyGoal {
  const { today, now, limit, mode, reps, activity, practice, days, missed, tournament, nudge } = input;
  const pace = paceOf(reps, activity, practice, today);
  const { reviews, fresh } = waiting(reps, now);
  const spots = troubleSpots(reps).length;
  const reviewMinutes = minutesFor(reviews, pace);
  const work = reviewMinutes + minutesFor(fresh, pace) + missed * 0.5 + Math.min(spots, 10) * 0.3;

  const todo = [
    reviews.length ? `${plural(reviews.length, 'line')} to review` : null,
    fresh.length ? plural(fresh.length, 'new line') : null,
    missed ? `${plural(missed, 'move')} you missed in games` : null,
    !missed && spots ? plural(spots, 'trouble spot') : null,
  ].filter((x): x is string => !!x);
  const list = todo.length ? `${todo.slice(0, 2).join(' and ')}.` : 'Nothing is due, so this keeps you sharp.';

  if (mode === 'fixed') {
    const behind = reviewMinutes > 2 * limit;
    return { minutes: limit, able: limit, behind, reason: behind ? `${plural(reviews.length, 'line')} to review. Nothing new until you catch up.` : list };
  }

  // What they manage: the time they gave to recent plans, or the plan itself if they finished it sooner.
  const recent = Array.from({ length: RECENT }, (_, i) => before(today, i + 1)).filter((d) => days[d]);
  const gave = recent
    .map((d) => {
      const a = activity[d] ?? {};
      const spent = ((a.drill ?? 0) + (a.repertoire ?? 0)) / 60;
      // A short day that was finished says nothing against managing more.
      return days[d].done ? Math.max(days[d].minutes, days[d].able ?? 0, Math.min(spent, 2 * days[d].minutes)) : spent;
    })
    .filter((m) => m >= 1);
  let able = gave.length >= 3 ? median(gave) : START;
  const finished = recent.filter((d) => days[d].done).length;
  const share = recent.length ? finished / recent.length : 0;
  const growing = recent.length >= 4 && share >= 0.75;
  // Days without opening the app have no plan, so they are looked for as gaps before the latest one.
  const started = Object.keys(days).some((d) => d < before(today, RECENT - 1));
  const absent = started && recent.length <= 2;
  const struggling = absent || (recent.length >= 3 && share <= 0.34);
  if (growing) able *= 1.15;
  if (struggling) able *= 0.75;
  // Asking for less or more now and then moves what is planned on other days a little too.
  able *= 1 + 0.05 * recent.reduce((n, d) => n + (days[d].nudge ?? 0), 0);

  const phase = phaseOf(tournament, today);
  const left = tournament ? daysUntil(tournament.day, today) : null;
  if (phase === 'build') able *= 1.2;
  const eve = left === 0 || left === 1;
  let minutes = Math.min(able, Math.max(work, LEAST));
  const run = busyRun(days, today);
  // Only where there is something to lighten.
  const rest = !eve && phase !== 'refresh' && !nudge && run > 0 && run % BUSY === 0 && Math.min(minutes, limit) >= LEAST + 2;
  if (rest) minutes *= 0.5;
  if (eve) minutes = Math.min(minutes, LEAST + 3);
  if (nudge === -1) minutes *= 0.6;
  // Asked for more, it adds something even if little is due.
  if (nudge === 1) minutes = Math.max(minutes * 1.5, minutes + 5);
  minutes = Math.min(limit, Math.max(Math.min(LEAST, limit), Math.round(minutes)));

  const behind = reviewMinutes > 2 * Math.max(able, LEAST) && reviews.length >= 10;
  const reason = nudge
    ? `${nudge > 0 ? 'More' : 'Less'} today, as you asked.`
    : eve
      ? left === 0
        ? 'Just a quick look before you play.'
        : 'A light day before your tournament.'
      : rest
        ? `A lighter day after ${run} finished in a row.`
        : behind
          ? `${plural(reviews.length, 'line')} to review. Nothing new until you catch up.`
          : struggling
            ? 'A short one to get you going again.'
            : fresh.length > 10 && work > 1.5 * minutes
              ? `${plural(fresh.length, 'new line')}, a few at a time.`
              : growing && minutes > median(gave) && minutes < limit
                ? `A little more, as you finished ${finished} of your last ${recent.length} plans.`
                : list;
  return { minutes, able: Math.min(limit, Math.round(able)), reason, behind };
}

/** What to say the day comes to once its tasks are known: there may be less to do than there is time for. */
export function shownGoal(goal: DailyGoal, taskMinutes: number, nudge?: -1 | 1): Pick<DailyGoal, 'minutes' | 'reason'> {
  if (taskMinutes >= goal.minutes) return goal;
  const all = nudge === 1 && taskMinutes < goal.minutes - 2;
  return { minutes: taskMinutes, reason: all ? "That's everything worth doing today." : goal.reason };
}

export interface WeeklyGoals {
  days: number;
  games: number;
}

/**
 * The week's goals, for those who let the app decide: a day more than they have been managing, and rapid games in
 * keeping with how well their lines hold up in them.
 */
export function weeklyGoals(practice: Practice, games: { compared: number; followed: number } | null, now: Date): WeeklyGoals {
  const weeks = [1, 2, 3].map((n) => weekOf(practice, addDays(now, -7 * n)).days.filter((d) => d.lines > 0).length).filter((n) => n > 0);
  const usual = weeks.length ? weeks.reduce((a, b) => a + b, 0) / weeks.length : 3;
  const share = games && games.compared >= 10 ? games.followed / games.compared : null;
  return {
    days: Math.max(3, Math.min(6, Math.round(usual) + 1)),
    // Leaving your lines in most games means drilling will help more than playing.
    games: share === null ? 3 : share < 0.5 ? 2 : share > 0.8 ? 5 : 3,
  };
}
