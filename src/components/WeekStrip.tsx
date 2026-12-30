import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Practice, weekOf } from '../lib/practice';
import { colors, space } from '../theme';
import { Icon, icons } from './ui';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** The week as seven dots, filled on days with a line drilled. */
export function WeekStrip({ practice, now, onPress }: { practice: Practice; now: Date; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel="This week" disabled={!onPress} onPress={onPress} style={styles.row}>
      {weekOf(practice, now).days.map((d, i) => {
        const done = d.lines > 0;
        const today = d.when === 'today';
        return (
          <View key={d.key} style={styles.day}>
            <Text style={[styles.letter, today && { color: colors.text }]}>{LETTERS[i]}</Text>
            <View style={[styles.dot, done && styles.done, today && !done && styles.today]}>
              {done ? <Icon name={icons.tick} size={13} color={colors.onAccent} /> : null}
            </View>
          </View>
        );
      })}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.xs },
  day: { alignItems: 'center', gap: 8 },
  letter: { color: colors.faint, fontSize: 12, fontWeight: '600' },
  dot: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'transparent' },
  done: { backgroundColor: colors.accent },
  today: { borderColor: colors.accent },
});
