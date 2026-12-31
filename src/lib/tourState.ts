import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/** Whether the tour of the app is open. It opens by itself once, the first time the app is used. */

const KEY = 'openingforge:tour:v1';

let open = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  open = next;
  listeners.forEach((l) => l());
}

void AsyncStorage.getItem(KEY)
  .then((seen) => {
    if (!seen) set(true);
  })
  .catch(() => {});

export const openTour = () => set(true);

export function closeTour() {
  set(false);
  void AsyncStorage.setItem(KEY, 'seen').catch(() => {});
}

export function useTourOpen(): boolean {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => open,
  );
}
