import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, ListGroup, ListRow, SectionLabel, icons } from '../components/ui';
import { openingGroups } from '../lib/groups';
import { useGames } from '../lib/gamesService';
import { formatTime } from '../lib/reminders';
import { updateReminder, useReminderSettings } from '../lib/reminderService';
import { BookState, useBookState } from '../book/bookStore';
import { LimitSheet } from '../components/GoalSetup';
import { GetBookCard } from '../components/BookGate';
import { setPreferences, useBoardTheme, usePreferences } from '../lib/preferences';
import { useRepertoires } from '../lib/store';
import { setGoals, useTraining } from '../lib/trainingService';
import { colors, space, type } from '../theme';
import { VERSION } from '../version';


function bookDetail(s: BookState): string {
  if (s.kind === 'ready') return s.updating ? `Updating ${s.updating.total ? Math.round((100 * s.updating.written) / s.updating.total) : 0}%` : s.update ? 'Update available' : `${Math.round(s.bytes / 1e6)} MB`;
  if (s.kind === 'downloading') return `${s.total ? Math.round((100 * s.written) / s.total) : 0}%`;
  if (s.kind === 'none') return 'Not downloaded';
  return '';
}

export default function Settings() {
  const { repertoires } = useRepertoires();
  const book = useBookState();
  const { username } = useGames();
  const openings = useMemo(() => openingGroups(repertoires).length, [repertoires]);
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <GetBookCard />

        <SectionLabel>Your data</SectionLabel>
        <ListGroup>
          <ListRow
            icon={icons.backup}
            iconColor="#3A7BD5"
            title="Back up and restore"
            detail={`${openings} ${openings === 1 ? 'opening' : 'openings'}`}
            onPress={() => router.push('/backup')}
            last
          />
        </ListGroup>

        {book.kind === 'ready' ? (
          <>
            <DailyGoal />

            <Reminder />

            <BoardSettings />

            <SectionLabel>Opening book</SectionLabel>
            <ListGroup>
              <ListRow
                icon={icons.book}
                iconColor="#9B59B6"
                title="Opening book"
                detail={bookDetail(book)}
                onPress={() => router.push('/book')}
                last
              />
            </ListGroup>

            <SectionLabel>Your games</SectionLabel>
            <ListGroup>
              <ListRow
                icon={icons.games}
                iconColor="#4CAF7A"
                title="Lichess games"
                detail={username ?? 'Not set up'}
                onPress={() => router.push('/games')}
                last
              />
            </ListGroup>
          </>
        ) : null}

        <SectionLabel>About</SectionLabel>
        <ListGroup>
          <ListRow icon={icons.feedback} iconColor="#4CAF7A" title="Send feedback" onPress={() => router.push('/feedback')} />
          {/* Keep this row: the GPL requires the licence notices and the link to the source code to stay easy to find. Never put it behind a paywall. */}
          <ListRow icon={icons.info} iconColor="#6B7280" title="About and licences" detail={VERSION} onPress={() => router.push('/licenses')} last />
        </ListGroup>
        <Text style={styles.note}>
          OpeningForge is not affiliated with or endorsed by Chess.com or Lichess.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

/** How much time the daily plan may take, and whether it adapts. The user is first asked on Home. */
function DailyGoal() {
  const training = useTraining();
  const [picking, setPicking] = useState(false);
  if (!training) return null;
  const { minutes, mode } = training.goals;
  return (
    <>
      <SectionLabel>Daily goal</SectionLabel>
      <ListGroup>
        <ListRow icon={icons.clock} iconColor="#4CAF7A" title="Most time a day" detail={`${minutes} min`} onPress={() => setPicking(true)} />
        <ListRow
          icon={icons.progress}
          iconColor="#E8A33D"
          title="Adapt to my habits"
          right={
            <Switch
              value={mode !== 'fixed'}
              onValueChange={(on) => setGoals({ mode: on ? 'adaptive' : 'fixed' })}
              trackColor={{ true: colors.good, false: colors.cardAlt }}
              accessibilityLabel="Adapt to my habits"
            />
          }
          last
        />
      </ListGroup>
      <LimitSheet visible={picking} value={minutes} onClose={() => setPicking(false)} />
    </>
  );
}

function BoardSettings() {
  const { sounds } = usePreferences();
  const theme = useBoardTheme();
  return (
    <>
      <SectionLabel>Board</SectionLabel>
      <ListGroup>
        <ListRow
          icon={icons.palette}
          iconColor="#D9657B"
          title="Board colours"
          detail={theme.name}
          onPress={() => router.push('/board-colours')}
        />
        <ListRow
          icon={icons.sound}
          iconColor="#3A7BD5"
          title="Sounds"
          right={
            <Switch
              value={sounds}
              onValueChange={(v) => setPreferences({ sounds: v })}
              trackColor={{ true: colors.good, false: colors.cardAlt }}
              accessibilityLabel="Sounds"
            />
          }
          last
        />
      </ListGroup>
    </>
  );
}

function Reminder() {
  const { settings, loaded } = useReminderSettings();
  const [picking, setPicking] = useState(false);
  const toggle = async (on: boolean) => {
    const result = await updateReminder({ enabled: on });
    if (result === 'denied') {
      Alert.alert(
        'Notifications are off',
        'To get a reminder, allow notifications for this app in your phone\'s Settings, then try again.',
        [{ text: 'Not now', style: 'cancel' }, { text: 'Open Settings', onPress: () => void Linking.openSettings() }],
      );
    }
  };
  return (
    <>
      <SectionLabel>Daily reminder</SectionLabel>
      <ListGroup>
        <ListRow
          icon={icons.bell}
          iconColor="#E8A33D"
          title="Remind me"
          right={
            <Switch
              value={settings.enabled}
              disabled={!loaded}
              onValueChange={(v) => void toggle(v)}
              trackColor={{ true: colors.good, false: colors.cardAlt }}
              accessibilityLabel="Daily reminder"
            />
          }
          last={!settings.enabled}
        />
        {settings.enabled ? (
          <ListRow
            icon={icons.clock}
            iconColor="#3A7BD5"
            title="Time"
            detail={formatTime(settings.hour, settings.minute)}
            onPress={() => setPicking(true)}
            last
          />
        ) : null}
      </ListGroup>
      <TimePicker
        visible={picking}
        hour={settings.hour}
        minute={settings.minute}
        onClose={() => setPicking(false)}
        onSave={(hour, minute) => {
          setPicking(false);
          void updateReminder({ hour, minute });
        }}
      />
    </>
  );
}

/** Hour and minute (in 15-minute steps) with arrows. */
function TimePicker({ visible, hour, minute, onClose, onSave }: {
  visible: boolean;
  hour: number;
  minute: number;
  onClose: () => void;
  onSave: (hour: number, minute: number) => void;
}) {
  const [h, setH] = useState(hour);
  const [m, setM] = useState(minute);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onShow={() => (setH(hour), setM(minute))}>
      <View style={styles.backdrop}>
        <View style={styles.dialog}>
          <Text style={type.headline}>Reminder time</Text>
          <Text style={styles.time}>{formatTime(h, m)}</Text>
          <View style={styles.steppers}>
            <Stepper label="Hour" onDown={() => setH((h + 23) % 24)} onUp={() => setH((h + 1) % 24)} />
            <Stepper label="Minutes" onDown={() => setM((m + 45) % 60)} onUp={() => setM((m + 15) % 60)} />
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title="Cancel" kind="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button title="Save" onPress={() => onSave(h, m)} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Stepper({ label, onDown, onUp }: { label: string; onDown: () => void; onUp: () => void }) {
  return (
    <View style={styles.stepper}>
      <Pressable onPress={onDown} style={styles.stepBtn} accessibilityLabel={`Earlier ${label.toLowerCase()}`} hitSlop={6}>
        <Text style={styles.stepText}>−</Text>
      </Pressable>
      <Text style={type.caption}>{label}</Text>
      <Pressable onPress={onUp} style={styles.stepBtn} accessibilityLabel={`Later ${label.toLowerCase()}`} hitSlop={6}>
        <Text style={styles.stepText}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: space.xl },
  dialog: { backgroundColor: colors.card, borderRadius: 16, padding: space.xl, gap: space.lg },
  time: { color: colors.text, fontSize: 40, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] },
  steppers: { flexDirection: 'row', gap: space.md },
  stepper: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.bg, borderRadius: 12, padding: space.sm },
  stepBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: colors.text, fontSize: 22, fontWeight: '700' },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.xl, paddingTop: space.sm, paddingBottom: space.xxl },
  note: { ...type.callout, fontSize: 13, color: colors.faint, marginTop: space.sm, marginHorizontal: space.xs },
});
