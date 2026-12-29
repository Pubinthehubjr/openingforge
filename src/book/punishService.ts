import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useEngine } from '../engine/EngineProvider';
import { patient } from '../engine/patient';
import type { Group } from '../lib/groups';
import type { Evaluate } from '../lib/mistakes';
import { PunishRecords, Puzzle, ROUND, again, extend, fresh, record } from '../lib/punishRound';
import type { Repertoire } from '../lib/repertoire';
import { Punishment, Suspect, grade, punish, staysIn, suspects } from './blunders';
import { getBook } from './bookStore';

/** Keeps the blunders found and how practising them went, so that each move is only checked once. */

const KEY = 'openingforge:punish:v1';

interface State {
  loaded: boolean;
  /** By position and move: how to punish it, or 0 if it is no such blunder. */
  checked: Record<string, Punishment | 0>;
  records: PunishRecords;
}

let state: State = { loaded: false, checked: {}, records: {} };
const listeners = new Set<() => void>();

function set(change: Partial<State>) {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
}

function save() {
  const { checked, records } = state;
  void AsyncStorage.setItem(KEY, JSON.stringify({ checked, records })).catch((e) => console.warn('Could not save blunders', e));
}

void AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (raw) set(JSON.parse(raw) as Partial<State>);
  })
  .catch(() => {})
  .finally(() => set({ loaded: true }));

export function recordPunish(key: string, right: boolean): void {
  set({ records: record(state.records, key, right) });
  save();
}

/** Results say little about moves below this, and few blunders are left there. */
const MIN_HINT = 0.01;
/** Give up on finding more after this many moves in one go. */
const MAX_SEARCH = 150;

/** The moves to check in each opening, until the repertoire's moves change. */
const remembered = new WeakMap<Repertoire['nodes'], Map<string, Suspect[]>>();

const known = (s: Suspect): Puzzle | null => {
  const c = state.checked[s.key];
  return c ? { ...s, ...c } : null;
};

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Set while the user waits for their move to be graded. The engine does one thing at a time, and this comes first. */
let urgent: Promise<unknown> | null = null;

/** Asks the engine, and again if something else cut the search short, such as an analysis that has just closed. */
function persistent(evaluate: Evaluate, live: () => boolean, before: () => Promise<unknown> = async () => {}): Evaluate {
  const ask = patient(evaluate, live);
  return async (fen, opts) => {
    for (let tries = 0; tries < 40 && live(); tries++) {
      await before();
      const verdict = await ask(fen, opts);
      if (verdict) return verdict;
      await wait(100);
    }
    return null;
  };
}

/** For looking for blunders: makes way for grading. */
const inBackground = (evaluate: Evaluate, live: () => boolean) =>
  persistent(evaluate, live, async () => {
    while (urgent) await urgent;
  });

export interface PunishRound {
  /** Null until the round has begun. It grows while `searching`. */
  puzzles: Puzzle[] | null;
  searching: boolean;
  failed: boolean;
  /** How good a move is, or null if that couldn't be worked out. */
  gradeMove: (puzzle: Puzzle, uci: string) => Promise<'best' | 'good' | 'miss' | null>;
  /** Starts another round, or tries again. */
  restart: () => void;
}

/** A round of blunders in an opening: ones not practised yet, looking for more if there are too few. */
export function usePunishRound(rep: Repertoire | undefined, group: Group | undefined): PunishRound {
  const { evaluate, stop, status } = useEngine();
  const loaded = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state.loaded,
  );
  const [puzzles, setPuzzles] = useState<Puzzle[] | null>(null);
  const [searching, setSearching] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Kept while the engine starts or the screen is left for a moment, so the user's place isn't lost.
  const round = useRef<Puzzle[]>([]);
  /** Whether the screen is in front. */
  const front = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (!rep || !group || !loaded) return;
      let live = true;
      front.current = true;
      let asking = false;
      // Going through the book takes a moment: let the screen appear first.
      const timer = setTimeout(async () => {
        const book = getBook();
        if (!book) return;
        const all = remembered.get(rep.nodes)?.get(group.name) ?? (await suspects(rep, (fen) => book.movesFromFen(fen), group, () => new Promise((r) => setTimeout(r, 0))));
        if (!remembered.has(rep.nodes)) remembered.set(rep.nodes, new Map());
        remembered.get(rep.nodes)!.set(group.name, all);
        if (!live) return;
        const mine = all.flatMap((s) => known(s) ?? []).filter((p) => staysIn(p, group));
        const add = (more: Puzzle[]) => {
          round.current = extend(round.current, more);
          setPuzzles(round.current);
        };
        add(fresh(mine, state.records));
        try {
          if (round.current.length < ROUND) {
            if (status === 'error') throw new Error('Stockfish could not start');
            if (status !== 'ready') return; // This runs again once it is.
            const ask = inBackground(evaluate, () => live);
            let tried = 0;
            for (const s of all) {
              if (round.current.length >= ROUND || tried >= MAX_SEARCH || s.hint < MIN_HINT) break;
              if (state.checked[s.key] !== undefined || !staysIn(s, group)) continue;
              tried++;
              asking = true;
              const found = await punish(ask, s);
              asking = false;
              // The screen has gone, or something else is using the engine.
              if (found === null || !live) return;
              set({ checked: { ...state.checked, [s.key]: found || 0 } });
              if (found) add([{ ...s, ...found }]);
              if (found || tried % 10 === 0) save();
            }
            save();
          }
        } catch (e) {
          console.warn('Could not look for blunders', e);
          if (live) setFailed(true);
        }
        if (!live) return;
        add(again(mine, state.records));
        setSearching(false);
      }, 50);
      return () => {
        live = false;
        front.current = false;
        clearTimeout(timer);
        if (asking) stop();
        save();
      };
      // The repertoire doesn't change while this screen is open.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rep?.id, group?.name, loaded, status, evaluate, stop, attempt]),
  );

  const ready = useRef(false);
  useEffect(() => {
    ready.current = status === 'ready';
  }, [status]);
  const gradeMove: PunishRound['gradeMove'] = async (puzzle, uci) => {
    while (urgent) await urgent;
    const job = (async () => {
      // Blunders found before can be shown while the engine is still starting.
      for (let i = 0; i < 40 && !ready.current && !puzzle.good.includes(uci); i++) await wait(250);
      return grade(persistent(evaluate, () => front.current), puzzle, uci);
    })().catch(() => null);
    urgent = job;
    const result = await job;
    urgent = null;
    return result;
  };

  const restart = () => {
    round.current = [];
    setPuzzles(null);
    setSearching(true);
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  return { puzzles, searching, failed, gradeMove, restart };
}
