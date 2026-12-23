import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Board } from '../../components/Board';
import { AddLineSheet } from '../../components/AddLineSheet';
import { Badge, Button, Card, Icon, ProgressBar, ScreenTitle, SideDot, icons } from '../../components/ui';
import { useGaps } from '../../book/useGaps';
import { OpeningGroup, SIDE_IDS, deleteGroup, openingGroups } from '../../lib/groups';
import { Repertoire, countUserMoves } from '../../lib/repertoire';
import { dueCount, nextDueLabel } from '../../lib/srs';
import { learnedCount, mainLineFen } from '../../lib/stats';
import { useMistakes } from '../../lib/mistakesService';
import { useRepertoires } from '../../lib/store';
import { colors, radius, space, type } from '../../theme';

const PREVIEW = 92;

export default function Repertoires() {
  const { repertoires, loaded, update, get } = useRepertoires();
  const [creating, setCreating] = useState(false);
  const groups = useMemo(() => openingGroups(repertoires), [repertoires]);

  const confirmDelete = ({ group }: OpeningGroup) => {
    const n = group.leaves.length;
    Alert.alert(
      `Delete ${group.name}?`,
      `Its ${n === 1 ? 'line' : `${n} lines`} will be removed. Moves your other openings also use are kept.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => update(SIDE_IDS[group.side], (r) => deleteGroup(r, group.name)) },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        data={groups}
        keyExtractor={(g) => g.key}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
        ListHeaderComponent={
          <>
            <ScreenTitle
              title="Repertoires"
              subtitle={groups.length > 0 ? 'Grouped by opening · long-press to delete' : undefined}
              action={{ icon: icons.add, label: 'Add a line', onPress: () => setCreating(true) }}
            />
            {groups.length > 0 ? <MistakesCard /> : null}
            {(['w', 'b'] as const).map((s) =>
              groups.some((g) => g.group.side === s) ? <SideGaps key={s} rep={get(SIDE_IDS[s])} /> : null,
            )}
          </>
        }
        ListEmptyComponent={
          loaded ? (
            <Card style={styles.empty}>
              <Text style={type.title}>No lines yet</Text>
              <Text style={[type.callout, { textAlign: 'center' }]}>
                Play the moves you want to know, as White or as Black. OpeningForge names each opening and groups your lines
                for you.
              </Text>
              <Button title="Add a line" icon={icons.add} onPress={() => setCreating(true)} style={{ alignSelf: 'stretch' }} />
            </Card>
          ) : undefined
        }
        renderItem={({ item }) => (
          <GroupCard item={item} side={get(SIDE_IDS[item.group.side])} onLongPress={() => confirmDelete(item)} />
        )}
      />
      <AddLineSheet visible={creating} onClose={() => setCreating(false)} />
    </SafeAreaView>
  );
}

/** What the mistake check has found so far, or an invitation to run it. */
function MistakesCard() {
  const { loaded, total, checked, mistakes } = useMistakes();
  if (!loaded || total === 0) return null;
  const n = mistakes.length;
  const text =
    n > 0
      ? `Mistake check: ${n} ${n === 1 ? 'move' : 'moves'} to look at`
      : checked === 0
        ? 'Check your moves for mistakes'
        : checked < total
          ? `Mistake check: ${total - checked} ${total - checked === 1 ? 'move' : 'moves'} left to check`
          : 'Mistake check: no mistakes found';
  const done = n === 0 && checked === total;
  return (
    <Card onPress={() => router.push('/mistakes')} style={styles.sideGaps}>
      <Icon name={done ? icons.check : icons.mistakes} size={15} color={done ? colors.good : colors.accent} />
      <Text style={[type.body, { flex: 1 }]}>{text}</Text>
      <Icon name={icons.chevron} size={13} color={colors.faint} />
    </Card>
  );
}

/** All gaps across one side's lines, including replies that lead to openings you have no lines for. */
function SideGaps({ rep }: { rep?: Repertoire }) {
  const gaps = useGaps(rep, undefined);
  if (!rep || !gaps || gaps.length === 0) return null;
  return (
    <Card onPress={() => router.push(`/gaps/${SIDE_IDS[rep.side]}`)} style={styles.sideGaps}>
      <SideDot side={rep.side} />
      <Text style={[type.body, { flex: 1 }]}>
        All {rep.side === 'w' ? 'White' : 'Black'} lines: {gaps.length} {gaps.length === 1 ? 'gap' : 'gaps'}
      </Text>
      <Icon name={icons.chevron} size={13} color={colors.faint} />
    </Card>
  );
}

function GroupCard({ item, side, onLongPress }: { item: OpeningGroup; side?: Repertoire; onLongPress: () => void }) {
  const rep = item.view;
  const gaps = useGaps(side, item.group);
  const href = encodeURIComponent(item.key);
  const lines = item.group.leaves.length;
  const total = countUserMoves(rep);
  const due = dueCount(rep);
  const learned = learnedCount(rep);
  return (
    <Card onPress={() => router.push(`/rep/${href}`)} onLongPress={onLongPress} style={styles.card}>
      <View style={styles.preview} pointerEvents="none">
        <Board fen={mainLineFen(rep)} size={PREVIEW} orientation={rep.side} coordinates={false} />
      </View>
      <View style={styles.body}>
        <Text style={type.headline} numberOfLines={1}>
          {rep.name}
        </Text>
        <Text style={type.callout}>
          {rep.side === 'w' ? 'White' : 'Black'} · {lines} {lines === 1 ? 'line' : 'lines'} · {total} {total === 1 ? 'move' : 'moves'}
        </Text>
        <View style={styles.meta}>
          {due > 0 ? <Badge label={`${due} due`} /> : <Text style={styles.next}>{nextDueLabel(rep)}</Text>}
          {gaps && gaps.length > 0 ? (
            <Pressable onPress={() => router.push(`/gaps/${href}`)} hitSlop={6}>
              <Badge label={`${gaps.length} ${gaps.length === 1 ? 'gap' : 'gaps'}`} tone="muted" />
            </Pressable>
          ) : null}
        </View>
        <View style={styles.footer}>
          <View style={{ flex: 1 }}>
            <ProgressBar value={total === 0 ? 0 : learned / total} color={colors.good} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Drill ${rep.name}`}
            disabled={total === 0}
            onPress={() => router.push(`/drill/${href}`)}
            hitSlop={8}
            style={({ pressed }) => [styles.drill, total === 0 && { opacity: 0.35 }, pressed && { opacity: 0.7 }]}
          >
            <Icon name={icons.play} size={11} color={colors.onAccent} />
            <Text style={styles.drillText}>Drill</Text>
          </Pressable>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.xl, paddingTop: space.sm, paddingBottom: space.xxl },
  sideGaps: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, marginBottom: space.md },
  empty: { alignItems: 'center', gap: space.md, padding: space.xl },
  card: { flexDirection: 'row', gap: space.lg, padding: space.md },
  preview: { width: PREVIEW, height: PREVIEW, borderRadius: radius.sm, overflow: 'hidden' },
  body: { flex: 1, gap: 3, justifyContent: 'center' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  next: { color: colors.faint, fontSize: 13 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.sm },
  drill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.accent,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  drillText: { color: colors.onAccent, fontWeight: '700', fontSize: 13 },
});
