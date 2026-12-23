import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { useEngine } from '../engine/EngineProvider';
import { Check, Mistake, checkMove, findMistakes, movesToCheck } from './mistakes';
import { useRepertoires } from './store';

/** Keeps Stockfish's verdicts on the user's moves, so each move is only checked once. */

const KEY = 'openingforge:mistakes:v1';

interface State {
  loaded: boolean;
  checks: Record<string, Check>;
  /** Moves the user has chosen to keep playing, whatever Stockfish thinks. */
  kept: string[];
}

let state: State = { loaded: false, checks: {}, kept: [] };
const listeners = new Set<() => void>();

function set(change: Partial<State>) {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
}

function save() {
  const { checks, kept } = state;
  void AsyncStorage.setItem(KEY, JSON.stringify({ checks, kept })).catch((e) => console.warn('Could not save checks', e));
}

void AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (raw) set(JSON.parse(raw) as Partial<State>);
  })
  .catch(() => {})
  .finally(() => set({ loaded: true }));

export function setKept(key: string, keep: boolean): void {
  set({ kept: keep ? [...new Set([...state.kept, key])] : state.kept.filter((k) => k !== key) });
  save();
}

export interface MistakeReport {
  loaded: boolean;
  total: number;
  checked: number;
  /** Doubtful moves still to deal with, worst first. */
  mistakes: Mistake[];
  kept: Mistake[];
}

export function useMistakes(): MistakeReport {
  const s = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );
  const { repertoires, loaded } = useRepertoires();
  const moves = useMemo(() => movesToCheck(repertoires), [repertoires]);
  return useMemo(() => {
    const all = findMistakes(repertoires, moves, s.checks);
    const kept = new Set(s.kept);
    return {
      loaded: loaded && s.loaded,
      total: moves.length,
      checked: moves.filter((m) => s.checks[m.key]).length,
      mistakes: all.filter((m) => !kept.has(m.key)),
      kept: all.filter((m) => kept.has(m.key)),
    };
  }, [repertoires, moves, s, loaded]);
}

/**
 * Checks every move not checked yet, while the calling screen is in front. Stockfish does one thing at
 * a time, so leaving the screen pauses the check and coming back carries on.
 */
export function useMistakeCheck(): { failed: boolean; retry: () => void } {
  const { evaluate, stop, status } = useEngine();
  const { repertoires, loaded } = useRepertoires();
  const storeLoaded = useMistakes().loaded;
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!loaded || !storeLoaded || status !== 'ready') return;
      const moves = movesToCheck(repertoires);
      const todo = moves.filter((m) => !state.checks[m.key]);
      if (todo.length === 0) return;
      let live = true;
      let searching = true;
      void (async () => {
        let unsaved = 0;
        let failures = 0;
        for (let i = 0; i < todo.length; ) {
          const m = todo[i];
          let check: Check | null;
          try {
            check = await checkMove(evaluate, m.fen, m.uci, m.side);
          } catch {
            // No answer in time, perhaps because the phone was asleep: try the same move again.
            if (!live) break;
            if (++failures < 3) continue;
            setFailed(true);
            break;
          }
          // Another screen is using the engine now. Leave it alone; coming back here carries on.
          if (!check || !live) break;
          failures = 0;
          i++;
          set({ checks: { ...state.checks, [m.key]: check } });
          if (++unsaved % 10 === 0) save();
        }
        searching = false;
        if (live) {
          // Forget moves that are no longer in the repertoire.
          const current = new Set(moves.map((m) => m.key));
          set({ checks: Object.fromEntries(Object.entries(state.checks).filter(([k]) => current.has(k))) });
        }
        save();
      })();
      return () => {
        live = false;
        if (searching) stop();
      };
    }, [repertoires, loaded, storeLoaded, status, evaluate, stop, attempt]),
  );

  return { failed, retry: () => (setFailed(false), setAttempt((n) => n + 1)) };
}
