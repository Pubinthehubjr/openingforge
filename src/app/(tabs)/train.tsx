import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { withBook } from '../../components/BookGate';
import { AddLineSheet } from '../../components/AddLineSheet';
import { Button, Card, ProgressBar, ScreenTitle, SideDot, icons } from '../../components/ui';
import { countUserMoves } from '../../lib/repertoire';
import { TrainRow, learnedCount, trainRows, trainedLabel } from '../../lib/stats';
import { useRepertoires } from '../../lib/store';
import { colors, space, type } from '../../theme';

/** Every opening, the longest untrained first. Tap one to drill it. */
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
        ListHeaderComponent={<ScreenTitle title="Drill" />}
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
  return (
    <Card onPress={() => router.push(`/drill/${encodeURIComponent(key)}`)} style={styles.row}>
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
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.xl, paddingTop: space.sm, paddingBottom: space.xxl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  small: { color: colors.muted, fontSize: 12 },
  last: { alignItems: 'flex-end', gap: 3, minWidth: 84 },
  when: { color: colors.text, fontSize: 14, fontWeight: '600' },
});
