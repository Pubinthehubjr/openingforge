import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { GoalMode, LIMITS } from '../lib/activity';
import { setGoals } from '../lib/trainingService';
import { colors, radius, space, type } from '../theme';
import { Button, Card } from './ui';

const MODES: { mode: GoalMode; title: string; detail: string }[] = [
  { mode: 'adaptive', title: 'Adapts to me', detail: 'Set each day from what is due and how you are getting on, never over your limit.' },
  { mode: 'fixed', title: 'The same every day', detail: 'Always aims for this much time.' },
];

/** Asks once how much time the user has, and whether the app may ask for less. Settings can change both later. */
export function GoalSetup() {
  const [minutes, setMinutes] = useState(15);
  const [mode, setMode] = useState<GoalMode>('adaptive');
  return (
    <Card style={styles.card}>
      <Text style={type.title}>Set your daily goal</Text>
      <Text style={type.callout}>What is the most time you want to spend in a day?</Text>
      <Limits value={minutes} onChange={setMinutes} />
      <Text style={type.callout}>How should your goal work?</Text>
      <View style={{ gap: space.sm }}>
        {MODES.map((m) => (
          <Pressable
            key={m.mode}
            accessibilityRole="radio"
            accessibilityState={{ selected: mode === m.mode }}
            onPress={() => setMode(m.mode)}
            style={[styles.mode, mode === m.mode && styles.on]}
          >
            <Text style={type.headline}>{m.title}</Text>
            <Text style={type.callout}>{m.detail}</Text>
          </Pressable>
        ))}
      </View>
      <Button title="Set my goal" onPress={() => setGoals({ minutes, mode })} />
    </Card>
  );
}

function Limits({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  return (
    <View style={styles.limits}>
      {LIMITS.map((m) => (
        <Pressable
          key={m}
          accessibilityRole="radio"
          accessibilityState={{ selected: m === value }}
          accessibilityLabel={`${m} minutes`}
          onPress={() => onChange(m)}
          style={[styles.limit, m === value && styles.on]}
        >
          <Text style={[type.headline, m === value && { color: colors.accent }]}>{m} min</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Changes the most time a day, from Settings. */
export function LimitSheet({ visible, value, onClose }: { visible: boolean; value: number; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.dialog}>
          <Text style={type.title}>Most time a day</Text>
          <Limits value={value} onChange={(minutes) => setGoals({ minutes })} />
          <Button title="Done" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md, padding: space.xl },
  limits: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  limit: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.border },
  mode: { gap: 2, padding: space.md, borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.border },
  on: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  backdrop: { flex: 1, justifyContent: 'center', padding: space.xl, backgroundColor: 'rgba(0,0,0,0.6)' },
  dialog: { backgroundColor: colors.card, borderRadius: radius.xl, padding: space.xl, gap: space.lg },
});
