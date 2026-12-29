import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { ByHand } from '../lib/activity';
import { addDays, dayKey } from '../lib/practice';
import { addByHand, useTraining } from '../lib/trainingService';
import { colors, radius, space, type } from '../theme';
import { Button } from './ui';

const ROWS: { field: ByHand; label: string; step: number }[] = [
  { field: 'rapid', label: 'Rapid games', step: 1 },
  { field: 'blitz', label: 'Blitz games', step: 1 },
  { field: 'puzzles', label: 'Puzzles', step: 5 },
  { field: 'puzzleMinutes', label: 'Minutes on puzzles', step: 5 },
];

/** For games and puzzles the app can't count itself. Each tap is saved at once. */
export function AddActivitySheet({ visible, onClose, lichess }: { visible: boolean; onClose: () => void; lichess: boolean }) {
  const training = useTraining();
  const [back, setBack] = useState(0);
  const day = dayKey(addDays(new Date(), -back));
  const values = training?.activity[day] ?? {};
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} onShow={() => setBack(0)}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <Text style={type.title}>Add games or puzzles</Text>
          {lichess ? <Text style={type.callout}>Leave out Lichess: those are counted for you.</Text> : null}
          <View style={styles.days}>
            {['Today', 'Yesterday'].map((label, i) => (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityState={{ selected: back === i }}
                onPress={() => setBack(i)}
                style={[styles.day, back === i && styles.dayOn]}
              >
                <Text style={[type.headline, back !== i && { color: colors.muted }]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {ROWS.map(({ field, label, step }) => (
            <Stepper key={field} label={label} value={values[field] ?? 0} onChange={(by) => addByHand(day, field, by * step)} />
          ))}
          <Button title="Done" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

export function Stepper({ label, value, min = 0, max = Infinity, onChange }: { label: string; value: number; min?: number; max?: number; onChange: (by: 1 | -1) => void }) {
  const button = (by: 1 | -1, off: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${by > 0 ? 'More' : 'Fewer'}: ${label}`}
      disabled={off}
      hitSlop={6}
      onPress={() => onChange(by)}
      style={({ pressed }) => [styles.step, (pressed || off) && { opacity: 0.4 }]}
    >
      <Text style={styles.stepText}>{by > 0 ? '+' : '−'}</Text>
    </Pressable>
  );
  return (
    <View style={styles.row}>
      <Text style={[type.body, { flex: 1 }]}>{label}</Text>
      {button(-1, value <= min)}
      <Text style={styles.value}>{value}</Text>
      {button(1, value >= max)}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.xl,
    paddingBottom: space.xxl,
    gap: space.lg,
  },
  days: { flexDirection: 'row', gap: space.sm },
  day: { flex: 1, alignItems: 'center', paddingVertical: space.md, borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.border },
  dayOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  value: { ...type.headline, minWidth: 40, textAlign: 'center', fontVariant: ['tabular-nums'] },
  step: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: colors.text, fontSize: 22, fontWeight: '700' },
});
