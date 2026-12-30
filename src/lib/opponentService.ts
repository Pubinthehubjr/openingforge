import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { LichessError, PlayedGame, fetchGames } from './lichess';

/** Keeps the games of a few Lichess players to spar against, on the phone only. */

const INDEX = 'openingforge:opponents:v1';
const keyOf = (id: string) => `openingforge:opponent:${id}:v1`;
export const OPPONENT_GAMES = 200;
/** Each takes some space, so the one not opened for the longest makes way for a new one. */
export const MAX_OPPONENTS = 5;

export interface Opponent {
  /** The username in lower case. */
  id: string;
  name: string;
  checkedAt: number;
  games: PlayedGame[];
}

export interface OpponentsState {
  loaded: boolean;
  /** The latest added or updated first. */
  list: Opponent[];
  checking: { name: string; done: number; total: number } | null;
  error: string | null;
}

let state: OpponentsState = { loaded: false, list: [], checking: null, error: null };
const listeners = new Set<() => void>();

function set(change: Partial<OpponentsState>) {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
}

void (async () => {
  try {
    const ids = JSON.parse((await AsyncStorage.getItem(INDEX)) ?? '[]') as string[];
    const saved = await Promise.all(ids.map((id) => AsyncStorage.getItem(keyOf(id))));
    set({ list: saved.flatMap((raw) => (raw ? (JSON.parse(raw) as Opponent) : [])) });
  } catch (e) {
    console.warn('Could not read opponents', e);
  } finally {
    set({ loaded: true });
  }
})();

export function useOpponents(): OpponentsState {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );
}

export const opponentById = (id: string | null) => state.list.find((o) => o.id === id);

async function keep(list: Opponent[], changed?: Opponent) {
  const gone = state.list.filter((o) => !list.some((x) => x.id === o.id));
  set({ list });
  try {
    if (changed) await AsyncStorage.setItem(keyOf(changed.id), JSON.stringify(changed));
    await AsyncStorage.setItem(INDEX, JSON.stringify(list.map((o) => o.id)));
    await Promise.all(gone.map((o) => AsyncStorage.removeItem(keyOf(o.id))));
  } catch (e) {
    console.warn('Could not save opponents', e);
  }
}

/** Downloads a player's latest games. Gives their id once they can be sparred against, or null (see `error`). */
export async function addOpponent(name: string): Promise<string | null> {
  if (state.checking) return null;
  set({ checking: { name, done: 0, total: 0 }, error: null });
  try {
    const progress = (done: number, total: number) => {
      if (done % 5 === 0 || done === total) set({ checking: { name, done, total } });
    };
    let games = await fetchGames(name, { max: OPPONENT_GAMES, bullet: false }, progress);
    // Some people only play bullet.
    if (games.length === 0) games = await fetchGames(name, { max: OPPONENT_GAMES, bullet: true }, progress);
    if (games.length === 0) throw new LichessError(`${name} has no games on Lichess to learn from.`);
    games.sort((a, b) => b.playedAt - a.playedAt);
    const id = name.toLowerCase();
    const opponent: Opponent = { id, name, checkedAt: Date.now(), games };
    await keep([opponent, ...state.list.filter((o) => o.id !== id)].slice(0, MAX_OPPONENTS), opponent);
    set({ checking: null });
    return id;
  } catch (e) {
    set({ checking: null, error: e instanceof LichessError ? e.message : 'Something went wrong while reading their games. Try again.' });
    return null;
  }
}

export const removeOpponent = (id: string) => void keep(state.list.filter((o) => o.id !== id));
export const clearOpponentError = () => set({ error: null });
