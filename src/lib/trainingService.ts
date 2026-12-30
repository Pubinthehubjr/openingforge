import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { Activity, ByHand, DEFAULT_GOALS, Goals, Timed, addTo, cleanGoals, countedSeconds, mergeActivity } from './activity';
import type { BackupFile } from './backup';
import type { PlanDays } from './dailyGoal';
import type { Plan } from './plan';
import { dayKey } from './practice';
import { RaceBests, cleanBests, mergeBests } from './race';
import { Tournament, cleanTournament } from './tournament';

/** Keeps the record of training, the goals and today's plan, on the phone only. */

const KEY = 'openingforge:training:v1';

export interface Training {
  activity: Activity;
  goals: Goals;
  plan: Plan | null;
  tournament: Tournament | null;
  /** How each day's plan went, for deciding the next. */
  days: PlanDays;
  /** Best scores in the 60-second race. */
  races: RaceBests;
}

let state: Training = { activity: {}, goals: DEFAULT_GOALS, plan: null, tournament: null, days: {}, races: {} };
let loaded = false;
const listeners = new Set<() => void>();

function set(change: Partial<Training>) {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
  // Before the stored record arrives, saving would write over it.
  if (loaded) void AsyncStorage.setItem(KEY, JSON.stringify(state)).catch((e) => console.warn('Could not save training', e));
}

void AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (!raw) return;
    const saved = JSON.parse(raw) as Partial<Training>;
    state = { activity: mergeActivity(saved.activity ?? {}, state.activity), goals: cleanGoals(saved.goals), plan: saved.plan ?? null, tournament: cleanTournament(saved.tournament), days: saved.days ?? {}, races: cleanBests(saved.races) };
  })
  .catch(() => {})
  .finally(() => {
    loaded = true;
    // A new object, so that everything showing it notices.
    state = { ...state };
    listeners.forEach((l) => l());
  });

/** Null until loaded. */
export function useTraining(): Training | null {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => (loaded ? state : null),
  );
}

export const currentPlan = () => state.plan;
export const currentTraining = () => state;
/** What of it goes in a backup. */
export const currentExtras = () => ({ activity: state.activity, goals: state.goals, tournament: state.tournament, races: state.races });

/** Keeps a new plan, and notes how long it is among the days. */
export const setPlan = (plan: Plan, able?: number) =>
  set({ plan, days: { ...state.days, [plan.day]: { ...state.days[plan.day], minutes: plan.minutes, able, done: false } } });
export const setPlanDone = (day: string) => {
  if (state.days[day] && !state.days[day].done) set({ days: { ...state.days, [day]: { ...state.days[day], done: true } } });
};
/** Asks for less or more today. Asking for the other takes it back. */
export const nudgeToday = (day: string, by: -1 | 1) => {
  const now = state.days[day] ?? { minutes: 0 };
  set({ days: { ...state.days, [day]: { ...now, nudge: now.nudge === -by ? undefined : by } } });
};
export const setGoals = (change: Partial<Goals>) => set({ goals: { ...state.goals, ...change } });
export const recordRace = (id: string, moves: number) => {
  if (moves > 0) set({ races: mergeBests(state.races, { [id]: moves }) });
};
export const setTournament = (tournament: Tournament | null) => set({ tournament });
export const addByHand = (day: string, field: ByHand, amount: number) => set({ activity: addTo(state.activity, day, field, amount) });

/** From a backup: adds its days, and takes its goals and tournament if it has any. */
export const addTraining = ({ activity = {}, goals, tournament, races = {} }: Pick<BackupFile, 'activity' | 'goals' | 'tournament' | 'races'>) =>
  set({ activity: mergeActivity(state.activity, activity), ...(goals ? { goals: { ...goals, mode: goals.mode ?? state.goals.mode } } : {}), ...(tournament ? { tournament } : {}), races: mergeBests(state.races, races) });

// Time in the app. It runs from touch to touch while a screen that counts is open.

let counting: Timed | null = null;
let last = 0;
/** Counted but not saved yet: saving at every touch would be wasteful. */
let unsaved = 0;
const SAVE_EVERY = 20;

function count(now = Date.now()) {
  if (!counting) return;
  unsaved += countedSeconds(last, now);
  last = now;
}

function flush() {
  if (counting && unsaved > 0) {
    const seconds = unsaved;
    unsaved = 0;
    set({ activity: addTo(state.activity, dayKey(new Date()), counting, seconds) });
  }
}

/** Called at every touch in the app. */
export function noteTouch(): void {
  count();
  if (unsaved >= SAVE_EVERY) flush();
}

/** Counts the time this screen is open and in use. */
export function useTimed(kind: Timed): void {
  useFocusEffect(
    useCallback(() => {
      const start = () => {
        stop();
        counting = kind;
        last = Date.now();
      };
      const stop = () => {
        count();
        flush();
        counting = null;
      };
      start();
      const sub = AppState.addEventListener('change', (s) => (s === 'active' ? start() : counting && stop()));
      return () => {
        sub.remove();
        // The next screen may have started counting already.
        if (counting === kind) stop();
      };
    }, [kind]),
  );
}
