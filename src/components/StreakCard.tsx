import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { streak, weekOf } from '../lib/practice';
import { usePractice } from '../lib/practiceService';
import { colors, space, type } from '../theme';
import { Card, Icon, icons } from './ui';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Days practised in a row, and this week's lines against last week's. */
export function StreakCard() {
  const practice = usePractice();
  if (!practice) return null;
  const days = streak(practice);
  const week = weekOf(practice);
  const today = week.days.some((d) => d.when === 'today' && d.lines > 0);
  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <Icon name={icons.streak} size={22} color={days > 0 ? colors.accent : colors.faint} />
        <Text style={[type.headline, { flex: 1 }]}>{days > 0 ? `${days}-day streak` : 'No streak yet'}</Text>
      </View>
      <View style={styles.days}>
        {week.days.map((d, i) => (
          <View key={d.key} style={styles.day} accessible accessibilityLabel={`${d.key}: ${d.lines} lines`}>
            <Text style={[styles.letter, d.when === 'today' && { color: colors.text }]}>{LETTERS[i]}</Text>
            <View style={[styles.dot, d.lines > 0 && styles.done, d.when === 'today' && styles.today, d.when === 'future' && { opacity: 0.4 }]}>
              {d.lines > 0 ? <Text style={styles.count}>{d.lines}</Text> : null}
            </View>
          </View>
        ))}
      </View>
      <Text style={type.callout}>
        {today ? '' : days > 0 ? 'Drill a line today to keep it going. ' : 'Drill a line to start one. '}
        {week.lines} {week.lines === 1 ? 'line' : 'lines'} this week, {week.before} last week.
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md, marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: 6 },
  letter: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  dot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.cardAlt,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  done: { backgroundColor: colors.accent },
  today: { borderColor: colors.text },
  count: { color: colors.onAccent, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
