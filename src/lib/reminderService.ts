import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { DEFAULT_REMINDER, ReminderSettings, planReminders } from './reminders';
import { Repertoire } from './repertoire';
import { useRepertoires } from './store';

/**
 * Keeps the phone's scheduled reminders in step with the settings and the repertoires. Reminders are
 * local notifications made on the phone; nothing is sent to a server.
 */

const KEY = 'openingforge:reminder:v1';
const CHANNEL = 'daily-reminder';

let state: { settings: ReminderSettings; loaded: boolean } = { settings: DEFAULT_REMINDER, loaded: false };
let settings = state.settings;
const listeners = new Set<() => void>();
const emit = () => {
  state = { settings, loaded: state.loaded };
  listeners.forEach((l) => l());
};

void AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (raw) settings = { ...DEFAULT_REMINDER, ...(JSON.parse(raw) as Partial<ReminderSettings>) };
  })
  .catch(() => {})
  .finally(() => {
    state = { ...state, loaded: true };
    emit();
  });

export function useReminderSettings(): { settings: ReminderSettings; loaded: boolean } {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );
}

export type EnableResult = 'on' | 'denied';

/**
 * Changes the settings. Turning the reminder on asks for permission to show notifications first, and
 * leaves it off if that is refused.
 */
export async function updateReminder(change: Partial<ReminderSettings>): Promise<EnableResult | void> {
  if (change.enabled && !settings.enabled) {
    if (!(await askPermission())) return 'denied';
  }
  settings = { ...settings, ...change };
  emit();
  await AsyncStorage.setItem(KEY, JSON.stringify(settings)).catch(() => {});
  if (change.enabled) return 'on';
}

async function askPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Daily reminder',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

// Show the reminder even if the app happens to be open when it fires.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

let syncing: Promise<void> = Promise.resolve();

/** Replaces the scheduled reminders with a fresh plan. Calls run one after another. */
export function syncReminders(reps: Repertoire[], s: ReminderSettings): Promise<void> {
  syncing = syncing.then(async () => {
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
      if (!s.enabled || !(await Notifications.getPermissionsAsync()).granted) return;
      for (const r of planReminders(reps, s)) {
        await Notifications.scheduleNotificationAsync({
          content: { title: r.title, body: r.body },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.date, channelId: CHANNEL },
        });
      }
    } catch (e) {
      console.warn('Could not schedule reminders', e);
    }
  });
  return syncing;
}

/** Mounted once in the app: plans reminders again when lines, settings or the day change. */
export function ReminderSync(): null {
  const { repertoires, loaded: repsLoaded } = useRepertoires();
  const { settings: s, loaded: settingsLoaded } = useReminderSettings();

  useEffect(() => {
    if (!repsLoaded || !settingsLoaded) return;
    // Wait for a pause in editing or drilling before planning again.
    const t = setTimeout(() => void syncReminders(repertoires, s), 2000);
    return () => clearTimeout(t);
  }, [repertoires, s, repsLoaded, settingsLoaded]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && repsLoaded && settingsLoaded) void syncReminders(repertoires, s);
    });
    return () => sub.remove();
  }, [repertoires, s, repsLoaded, settingsLoaded]);

  return null;
}
