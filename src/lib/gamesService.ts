import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { ScanResult, scanGames } from './gameScan';
import { LichessError, PlayedGame, fetchGames, fetchPuzzles } from './lichess';
import { useRepertoires } from './store';

/**
 * The user's recent Lichess games, kept on the phone. Only the username is sent to Lichess, and only
 * once the user has entered one.
 */

const KEY = 'openingforge:lichess:v1';
export const MAX_GAMES = 100;
/** While the app is in use, look for new games by itself at most this often. */
const AUTO_EVERY = 60 * 60_000;

interface Saved {
  username: string | null;
  bullet: boolean;
  games: PlayedGame[];
  checkedAt: number | null;
  /** Puzzles done on Lichess, by date. */
  puzzles: Record<string, number>;
}

export interface GamesState extends Saved {
  loaded: boolean;
  /** Set while games are being downloaded and read. `total` is 0 until the download arrives. */
  checking: { done: number; total: number } | null;
  error: string | null;
}

const EMPTY: Saved = { username: null, bullet: false, games: [], checkedAt: null, puzzles: {} };
let state: GamesState = { ...EMPTY, loaded: false, checking: null, error: null };
const listeners = new Set<() => void>();

function set(change: Partial<GamesState>) {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
}

function save() {
  const { username, bullet, games, checkedAt, puzzles } = state;
  const saved: Saved = { username, bullet, games, checkedAt, puzzles };
  void AsyncStorage.setItem(KEY, JSON.stringify(saved)).catch((e) => console.warn('Could not save games', e));
}

void AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (raw) set({ ...EMPTY, ...(JSON.parse(raw) as Partial<Saved>) });
  })
  .catch(() => {})
  .finally(() => set({ loaded: true }));

export function useGames(): GamesState {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );
}

/** Changes whenever the account does, so a download for the old one is dropped. */
let current = 0;

/** Downloads games played since the last check (or the latest MAX_GAMES the first time). */
export async function checkGames(quiet = false): Promise<void> {
  const { username, bullet, games } = state;
  if (!username || state.checking) return;
  const mine = ++current;
  set({ checking: { done: 0, total: 0 }, error: null });
  try {
    const since = games.length ? games[0].playedAt + 1 : undefined;
    const fresh = await fetchGames(username, { max: MAX_GAMES, since, bullet }, (done, total) => {
      if (mine === current && (done % 5 === 0 || done === total)) set({ checking: { done, total } });
    });
    if (mine !== current) return;
    // One request at a time, as Lichess asks.
    const puzzles = await fetchPuzzles(username);
    if (mine !== current) return;
    const known = new Set(fresh.map((g) => g.id));
    const all = [...fresh, ...games.filter((g) => !known.has(g.id))].sort((a, b) => b.playedAt - a.playedAt);
    set({ games: all.slice(0, MAX_GAMES), checkedAt: Date.now(), checking: null, puzzles: { ...state.puzzles, ...puzzles } });
    save();
  } catch (e) {
    if (mine !== current) return;
    const message = e instanceof LichessError ? e.message : 'Something went wrong while reading your games. Try again.';
    set({ checking: null, error: quiet ? null : message });
  }
}

/** Switches to an account and downloads its games. */
export function setUsername(username: string): void {
  current++;
  set({ ...EMPTY, bullet: state.bullet, username, checking: null, error: null });
  save();
  void checkGames();
}

/** Forgets the account and its games. */
export function disconnect(): void {
  current++;
  set({ ...EMPTY, checking: null, error: null });
  save();
}

export function setBullet(bullet: boolean): void {
  current++;
  set({ bullet, games: [], checkedAt: null, checking: null, error: null });
  save();
  void checkGames();
}

/** The games compared with the current lines, or null until an account's games have been read. */
export function useScan(): ScanResult | null {
  const { games, checkedAt } = useGames();
  const { repertoires } = useRepertoires();
  return useMemo(() => (checkedAt ? scanGames(repertoires, games) : null), [repertoires, games, checkedAt]);
}

/** Looks for new games quietly, unless that was done in the last few minutes. */
export function refreshGames(): void {
  if (state.loaded && Date.now() - (state.checkedAt ?? 0) > 5 * 60_000) void checkGames(true);
}

/** Mounted once in the app: looks for new games when the app opens or comes back. */
export function GamesSync(): null {
  const { loaded } = useGames();
  useEffect(() => {
    if (!loaded) return;
    const check = () => {
      if (Date.now() - (state.checkedAt ?? 0) > AUTO_EVERY) void checkGames(true);
    };
    check();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') check();
    });
    return () => sub.remove();
  }, [loaded]);
  return null;
}
