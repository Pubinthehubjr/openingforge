import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AddLineSheet } from '../../components/AddLineSheet';
import { withBook } from '../../components/BookGate';
import { Knight } from '../../components/Knight';
import { Button, Card, Icon, ProgressRing, ScreenTitle, Segmented, SideDot, icons } from '../../components/ui';
import { ALL, RaceBests, raceKey } from '../../lib/race';
import { countUserMoves } from '../../lib/repertoire';
import { TrainRow, learnedCount, relativeTime, trainRows, trainedLabel, trainingSummary } from '../../lib/stats';
import { useRepertoires } from '../../lib/store';
import { useTraining } from '../../lib/trainingService';
import { colors, radius, space, type } from '../../theme';

type Mode = 'drill' | 'punish' | 'race';

const MODES = [
  { value: 'drill' as const, label: 'Drill', icon: icons.train },
  { value: 'punish' as const, label: 'Punish', icon: icons.punish },
  { value: 'race' as const, label: 'Race', icon: icons.race },
];
const ABOUT: Record<Mode, string> = {
  drill: 'Play your lines from memory.',
  punish: 'Punish the mistakes people really make.',
  race: 'As many positions as you can in 60 seconds.',
};

/** Everything due in one tap, then a way to practise and the openings to practise it on, the longest untrained first. */
export default withBook('Drill', DrillTab);

function DrillTab() {
  const { repertoires, loaded } = useRepertoires();
  const races = useTraining()?.races ?? {};
  const [creating, setCreating] = useState(false);
  const [mode, setMode] = useState<Mode>('drill');
  // Refreshed whenever the tab is opened, so "3 days ago" and the due counts are right.
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(useCallback(() => setNow(Date.now()), []));
  const rows = useMemo(() => trainRows(repertoires, now), [repertoires, now]);
  const summary = useMemo(() => trainingSummary(repertoires, now), [repertoires, now]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        data={rows}
        extraData={[mode, races]}
        keyExtractor={(r) => r.opening.key}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
            <ScreenTitle title="Drill" help="train" />
            {rows.length > 0 ? (
              <>
                <Card style={styles.due}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.dueNumber}>{summary.due}</Text>
                    <Text style={type.headline}>{summary.due === 1 ? 'line due' : 'lines due'}</Text>
                    <Text style={type.callout}>
                      {summary.due > 0 ? `About ${summary.minutes} min` : summary.nextReview ? `Next ${relativeTime(summary.nextReview, now)}` : 'All caught up'}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Drill every line due"
                    disabled={summary.due === 0}
                    onPress={() => router.push('/drill/due')}
                    style={({ pressed }) => [styles.play, summary.due === 0 && { opacity: 0.3 }, pressed && { transform: [{ scale: 0.95 }] }]}
                  >
                    <Icon name={icons.play} size={24} color={colors.onAccent} />
                  </Pressable>
                </Card>
                <Segmented options={MODES} value={mode} onChange={setMode} />
                <Text style={styles.about}>{ABOUT[mode]}</Text>
                {rows.length > 1 ? <AllRow mode={mode} best={races[raceKey(ALL)]} /> : null}
              </>
            ) : null}
          </>
        }
        ListEmptyComponent={
          loaded ? (
            <Card style={{ gap: space.md, padding: space.xl, overflow: 'hidden' }}>
              <Knight size={170} />
              <Text style={type.title}>Nothing to drill yet</Text>
              <Text style={type.callout}>Add a line you want to know, then come back here to drill it.</Text>
              <Button title="Add a line" icon={icons.add} onPress={() => setCreating(true)} />
            </Card>
          ) : undefined
        }
        renderItem={({ item, index }) => (
          <OpeningRow row={item} now={now} mode={mode} races={races} first={rows.length === 1} last={index === rows.length - 1} />
        )}
      />
      <AddLineSheet visible={creating} onClose={() => setCreating(false)} />
    </SafeAreaView>
  );
}

function AllRow({ mode, best }: { mode: Mode; best?: number }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/${mode}/${ALL}`)} style={({ pressed }) => [styles.row, styles.first, pressed && styles.pressed]}>
      <View style={styles.all}>
        <Icon name={icons.random} size={20} color={colors.accent} />
      </View>
      <View style={[styles.body, styles.divider]}>
        <Text style={[type.headline, styles.allText]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>All openings, randomised</Text>
        <Best best={mode === 'race' ? best : undefined} />
      </View>
    </Pressable>
  );
}

function OpeningRow({ row, now, mode, races, first, last }: { row: TrainRow; now: number; mode: Mode; races: RaceBests; first: boolean; last: boolean }) {
  const { view, key, title } = row.opening;
  const total = countUserMoves(view);
  const lines = row.opening.group.leaves.length;
  const learned = total === 0 ? 0 : learnedCount(view) / total;
  const href = encodeURIComponent(key);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${mode === 'drill' ? 'Drill' : mode === 'punish' ? 'Punish blunders in' : 'Race through'} ${title}`}
      onPress={() => router.push(`/${mode}/${href}`)}
      style={({ pressed }) => [styles.row, first && styles.first, last && styles.last, pressed && styles.pressed]}
    >
      <ProgressRing value={learned} size={44} stroke={4}>
        <SideDot side={view.side} size={13} />
      </ProgressRing>
      <View style={[styles.body, !last && styles.divider]}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={type.headline} numberOfLines={1}>
            {title}
          </Text>
          <Text style={type.callout} numberOfLines={1}>
            {lines} {lines === 1 ? 'line' : 'lines'} · {row.lastTrained === null ? 'New' : trainedLabel(row.lastTrained, now)}
          </Text>
        </View>
        {mode === 'drill' ? (
          <>
            {row.due > 0 ? (
              <View style={styles.badge} accessible accessibilityLabel={`${row.due} due`}>
                <Text style={styles.badgeText}>{row.due} due</Text>
              </View>
            ) : null}
            {lines > 1 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Choose a variation of ${title}`}
                onPress={() => router.push(`/variations/${href}`)}
                hitSlop={8}
                style={({ pressed }) => [styles.choose, pressed && { opacity: 0.6 }]}
              >
                <Icon name={icons.variations} size={16} color={colors.muted} />
              </Pressable>
            ) : (
              <View style={styles.choose} />
            )}
          </>
        ) : mode === 'race' ? (
          <Best best={races[raceKey(key)]} />
        ) : (
          <Icon name={icons.chevron} size={13} color={colors.faint} />
        )}
      </View>
    </Pressable>
  );
}

function Best({ best }: { best?: number }) {
  if (!best) return <Icon name={icons.chevron} size={13} color={colors.faint} />;
  return (
    <View style={styles.badge} accessible accessibilityLabel={`Best ${best}`}>
      <Text style={styles.badgeText}>Best {best}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.page, paddingTop: space.sm, paddingBottom: space.xxl },
  due: { flexDirection: 'row', alignItems: 'center', padding: space.xl, marginBottom: space.lg },
  dueNumber: { ...type.number, lineHeight: 48 },
  play: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  about: { ...type.callout, textAlign: 'center', marginTop: space.md, marginBottom: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg, backgroundColor: colors.card },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  pressed: { backgroundColor: colors.cardAlt },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 15, paddingRight: space.md },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  allText: { flex: 1, paddingVertical: 11 },
  all: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  badge: { backgroundColor: colors.accentSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { color: colors.accent, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  choose: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
});
