import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { withBook } from '../../components/BookGate';
import { AddLineSheet } from '../../components/AddLineSheet';
import { Button, Card, Icon, IconName, ProgressBar, ScreenTitle, SideDot, icons } from '../../components/ui';
import { ALL } from '../../lib/race';
import { countUserMoves } from '../../lib/repertoire';
import { TrainRow, learnedCount, trainRows, trainedLabel } from '../../lib/stats';
import { useRepertoires } from '../../lib/store';
import { colors, radius, space, type } from '../../theme';

/** Every opening, the longest untrained first. Tap one to drill it, or punish the blunders people make in it. */
export default withBook('Drill', DrillTab);

function DrillTab() {
  const { repertoires, loaded } = useRepertoires();
  const [creating, setCreating] = useState(false);
  // Refreshed whenever the tab is opened, so "3 days ago" and the due counts are right.
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(useCallback(() => setNow(Date.now()), []));
  const rows = useMemo(() => trainRows(repertoires, now), [repertoires, now]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.opening.key}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        ListHeaderComponent={
          <>
            <ScreenTitle title="Drill" help="train" />
            {rows.length > 1 ? (
              <Button title="Race through all openings" kind="secondary" icon={icons.race} onPress={() => router.push(`/race/${ALL}`)} style={{ marginBottom: space.md }} />
            ) : null}
          </>
        }
        ListEmptyComponent={
          loaded ? (
            <Card style={{ gap: space.md, padding: space.xl }}>
              <Text style={type.title}>Nothing to drill yet</Text>
              <Text style={type.callout}>Add a line you want to know, then come back here to drill it.</Text>
              <Button title="Add a line" icon={icons.add} onPress={() => setCreating(true)} />
            </Card>
          ) : undefined
        }
        renderItem={({ item }) => <OpeningRow row={item} now={now} />}
      />
      <AddLineSheet visible={creating} onClose={() => setCreating(false)} />
    </SafeAreaView>
  );
}

function OpeningRow({ row, now }: { row: TrainRow; now: number }) {
  const { view, key, title } = row.opening;
  const total = countUserMoves(view);
  const lines = row.opening.group.leaves.length;
  const drill = () => router.push(`/drill/${encodeURIComponent(key)}`);
  return (
    <Card onPress={drill} style={{ gap: space.md }}>
      <View style={styles.row}>
        <SideDot side={view.side} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={type.headline} numberOfLines={2}>
            {title}
          </Text>
          <ProgressBar value={total === 0 ? 0 : learnedCount(view) / total} />
          <Text style={[styles.small, row.due > 0 && { color: colors.accent, fontWeight: '600' }]}>
            {row.due > 0 ? `${row.due} of ${lines}` : lines} {lines === 1 ? 'line' : 'lines'}
            {row.due > 0 ? ' due' : ', none due'}
          </Text>
        </View>
        <View style={styles.last}>
          <Text style={styles.small}>Last trained</Text>
          <Text style={styles.when}>{trainedLabel(row.lastTrained, now)}</Text>
        </View>
      </View>
      <View style={styles.actions}>
        <Action title="Drill" icon={icons.train} label={`Drill ${title}`} onPress={drill} />
        <Action title="Punish" icon={icons.punish} label={`Punish blunders in ${title}`} onPress={() => router.push(`/punish/${encodeURIComponent(key)}`)} />
        <Action title="Race" icon={icons.race} label={`60-second race in ${title}`} onPress={() => router.push(`/race/${encodeURIComponent(key)}`)} />
      </View>
      {lines > 1 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Choose a variation of ${title}`}
          onPress={() => router.push(`/variations/${encodeURIComponent(key)}`)}
          hitSlop={6}
          style={({ pressed }) => [styles.choose, pressed && { opacity: 0.6 }]}
        >
          <Icon name={icons.variations} size={13} color={colors.muted} />
          <Text style={[type.callout, { flex: 1 }]}>Choose a variation</Text>
          <Icon name={icons.chevron} size={12} color={colors.faint} />
        </Pressable>
      ) : null}
    </Card>
  );
}

function Action({ title, icon, label, onPress }: { title: string; icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.action, pressed && { opacity: 0.7 }]}>
      <Icon name={icon} size={14} color={colors.accent} />
      <Text style={styles.actionText}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.xl, paddingTop: space.sm, paddingBottom: space.xxl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  choose: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.cardAlt,
  },
  actionText: { color: colors.text, fontSize: 15, fontWeight: '700' },
  small: { color: colors.muted, fontSize: 12 },
  last: { alignItems: 'flex-end', gap: 3, minWidth: 84 },
  when: { color: colors.text, fontSize: 14, fontWeight: '600' },
});
