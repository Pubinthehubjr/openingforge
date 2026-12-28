import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { BoardTheme, findTheme } from './boardThemes';

/** How the board looks and sounds. */
export interface Preferences {
  /** A board theme's id. */
  board: string;
  sounds: boolean;
}

const KEY = 'openingforge:preferences:v1';

let state: Preferences = { board: 'slate', sounds: true };
/** Whether the user has changed something before the stored settings arrived. */
let touched = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

void AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (!raw || touched) return;
    state = { ...state, ...(JSON.parse(raw) as Partial<Preferences>) };
    emit();
  })
  .catch(() => {});

export const preferences = () => state;

export function usePreferences(): Preferences {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), preferences);
}

export const useBoardTheme = (): BoardTheme => findTheme(usePreferences().board);

export function setPreferences(change: Partial<Preferences>): void {
  touched = true;
  state = { ...state, ...change };
  emit();
  void AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
}
