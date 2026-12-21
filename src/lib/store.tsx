import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Repertoire } from './repertoire';

const STORAGE_KEY = 'openingforge:repertoires:v1';

interface StoreValue {
  loaded: boolean;
  repertoires: Repertoire[];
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
        if (raw) setRepertoires(JSON.parse(raw) as Repertoire[]);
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
    setRepertoires((list) => list.map((r) => (r.id === id ? fn(r) : r)));
  }, []);

  const remove = useCallback((id: string) => {
    setRepertoires((list) => list.filter((r) => r.id !== id));
  }, []);

  const replaceAll = useCallback((list: Repertoire[]) => {
    setRepertoires(list);
  }, []);

  const value = useMemo<StoreValue>(
    () => ({
      loaded,
      repertoires,
      get: (id) => repertoires.find((r) => r.id === id),
      upsert,
      update,
      remove,
      replaceAll,
    }),
    [loaded, repertoires, upsert, update, remove, replaceAll],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useRepertoires(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useRepertoires must be used inside RepertoireStoreProvider');
  return ctx;
}
