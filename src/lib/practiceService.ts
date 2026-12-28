import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';
import { Practice, countLine, mergePractice, practiceFrom } from './practice';
import { useRepertoires } from './store';

/** Keeps the record of days practised, for the streak on Home. */

const KEY = 'openingforge:practice:v1';

/** Null until loaded. */
let practice: Practice | null = null;
/** Whether anything was stored. If not, start from what the repertoires remember. */
let stored = false;
const listeners = new Set<() => void>();

function set(next: Practice, save = true) {
  practice = next;
  listeners.forEach((l) => l());
  if (!save) return;
  stored = true;
  void AsyncStorage.setItem(KEY, JSON.stringify(next)).catch((e) => console.warn('Could not save practice days', e));
}

void AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (!raw) return set(practice ?? {}, false);
    stored = true;
    set(JSON.parse(raw) as Practice, false);
  })
  .catch(() => set(practice ?? {}, false));

export function usePractice(): Practice | null {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => practice,
  );
}

/** Counts a line drilled to its end today. */
export const recordPractice = () => set(countLine(practice ?? {}));

export const addPractice = (more: Practice) => set(mergePractice(practice ?? {}, more));

export const currentPractice = (): Practice => practice ?? {};

/** The first time, fills in the days from before the app kept count. */
export function PracticeSync(): null {
  const { repertoires, loaded } = useRepertoires();
  const p = usePractice();
  useEffect(() => {
    if (loaded && p && !stored) set(mergePractice(p, practiceFrom(repertoires)));
  }, [loaded, p, repertoires]);
  return null;
}
