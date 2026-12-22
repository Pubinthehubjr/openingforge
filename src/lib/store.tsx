import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { SIDE_IDS, emptySide, mergeBySide } from './groups';
import { Repertoire, Side } from './repertoire';

const STORAGE_KEY = 'openingforge:repertoires:v1';

/**
 * The user's lines: one repertoire per side, ids "w" and "b" (see lib/groups.ts). Repertoires saved by
 * earlier versions, one per opening, are merged into those when they are loaded or restored.
 */
interface StoreValue {
  loaded: boolean;
  repertoires: Repertoire[];
  /** A repertoire by id. "w" and "b" always give one, empty until the first line is saved. */
  get: (id: string) => Repertoire | undefined;
  upsert: (rep: Repertoire) => void;
  update: (id: string, fn: (rep: Repertoire) => Repertoire) => void;
  remove: (id: string) => void;
  /** Replaces every repertoire at once, e.g. when restoring a backup. */
  replaceAll: (list: Repertoire[]) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

export function RepertoireStoreProvider({ children }: { children: React.ReactNode }) {
  const [repertoires, setRepertoires] = useState<Repertoire[]>([]);
  const [loaded, setLoaded] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) setRepertoires(mergeBySide(JSON.parse(raw) as Repertoire[]));
      })
      .catch((e) => console.warn('Could not load repertoires', e))
      .finally(() => setLoaded(true));
  }, []);

  // Save shortly after each change, so rapid edits are written once.
  useEffect(() => {
    if (!loaded) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(repertoires)).catch((e) =>
        console.warn('Could not save repertoires', e),
      );
    }, 300);
  }, [repertoires, loaded]);

  const upsert = useCallback((rep: Repertoire) => {
    setRepertoires((list) => {
      const i = list.findIndex((r) => r.id === rep.id);
      if (i === -1) return [...list, rep];
      const next = list.slice();
      next[i] = rep;
      return next;
    });
  }, []);

  const update = useCallback((id: string, fn: (rep: Repertoire) => Repertoire) => {
    setRepertoires((list) => {
      const side = sideOf(id);
      if (side && !list.some((r) => r.id === id)) return [...list, fn(emptySide(side))];
      return list.map((r) => (r.id === id ? fn(r) : r));
    });
  }, []);

  const remove = useCallback((id: string) => {
    setRepertoires((list) => list.filter((r) => r.id !== id));
  }, []);

  const replaceAll = useCallback((list: Repertoire[]) => {
    setRepertoires(mergeBySide(list));
  }, []);

  const value = useMemo<StoreValue>(
    () => ({
      loaded,
      repertoires,
      get: (id) => {
        const found = repertoires.find((r) => r.id === id);
        const side = sideOf(id);
        return found ?? (side ? emptySide(side, 0) : undefined);
      },
      upsert,
      update,
      remove,
      replaceAll,
    }),
    [loaded, repertoires, upsert, update, remove, replaceAll],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

function sideOf(id: string): Side | null {
  return id === SIDE_IDS.w ? 'w' : id === SIDE_IDS.b ? 'b' : null;
}

export function useRepertoires(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useRepertoires must be used inside RepertoireStoreProvider');
  return ctx;
}
