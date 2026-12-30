import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { withBook } from '../../components/BookGate';
import { Board } from '../../components/Board';
import { SwipeToRemove } from '../../components/SwipeToRemove';
import { AddLineSheet } from '../../components/AddLineSheet';
import { RecommendedOpenings } from '../../components/RecommendedOpenings';
import { Button, Card, Icon, ProgressBar, ScreenTitle, SideDot, icons } from '../../components/ui';
import { coverageLabel } from '../../book/coverage';
import { useCoverage } from '../../book/useCoverage';
import { useGaps } from '../../book/useGaps';
import { OpeningGroup, SIDE_IDS, SIDE_NAMES, deleteGroup, openingFen, openingGroups } from '../../lib/groups';
import { Repertoire, START_FEN, Side, countUserMoves } from '../../lib/repertoire';
import { dueLeaves } from '../../lib/drill';
import { ownLinesAmong } from '../../lib/recommended';
import { nextDueLabel } from '../../lib/srs';
import { learnedCount, mainLineFen } from '../../lib/stats';
import { useMistakes } from '../../lib/mistakesService';
import { useRepertoires } from '../../lib/store';
import { colors, radius, space, type } from '../../theme';

const PREVIEW = 92;

export default withBook('Repertoires', Repertoires);

function Repertoires() {
  const { repertoires, loaded, update, get } = useRepertoires();
  const [creating, setCreating] = useState(false);
  const groups = useMemo(() => openingGroups(repertoires), [repertoires]);

  const confirmDelete = ({ group, title }: OpeningGroup) => {
    const rep = get(SIDE_IDS[group.side]);
    const own = rep ? ownLinesAmong(rep, group) : 0;
    Alert.alert(
      `Remove ${title}?`,
      (own > 0 ? `This includes ${own} ${own === 1 ? 'line' : 'lines'} that did not come from Recommended openings.\n\n` : '') +
        'Its lines will be removed. Lines seen in other openings will still appear there.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => update(SIDE_IDS[group.side], (r) => deleteGroup(r, group.name)) },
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
              help="repertoires"
              action={{ icon: icons.add, label: 'Add a line', onPress: () => setCreating(true) }}
            />
            {groups.length > 0 ? <MistakesCard /> : null}
            {(['w', 'b'] as const).map((s) =>
              groups.some((g) => g.group.side === s) ? <SideGaps key={s} rep={get(SIDE_IDS[s])} /> : null,
            )}
            {groups.length > 0 ? <ShowAllCard groups={groups} /> : null}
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
        ListFooterComponent={
          <>
            {groups.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setCreating(true)}
                style={({ pressed }) => [styles.addNew, pressed && { opacity: 0.6 }]}
              >
                <Icon name={icons.add} size={16} color={colors.accent} />
                <Text style={styles.addNewText}>Add new</Text>
              </Pressable>
            ) : null}
            {loaded ? <RecommendedOpenings /> : null}
          </>
        }
        renderItem={({ item }) => (
          <SwipeToRemove label={`Remove ${item.title}`} onRemove={() => confirmDelete(item)}>
            <GroupCard item={item} side={get(SIDE_IDS[item.group.side])} />
          </SwipeToRemove>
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

/** Opens the starting board with every line of one side to look through. */
function ShowAllCard({ groups }: { groups: OpeningGroup[] }) {
  const open = (s: Side) => router.push(`/rep/${SIDE_IDS[s]}?all=1`);
  const sides = (['w', 'b'] as const).filter((s) => groups.some((g) => g.group.side === s));
  return (
    <Card onPress={sides.length === 1 ? () => open(sides[0]) : undefined} style={[styles.card, { marginBottom: space.md }]}>
      <View style={styles.preview} pointerEvents="none">
        <Board fen={START_FEN} size={PREVIEW} orientation={sides[0]} coordinates={false} />
      </View>
      <View style={styles.body}>
        <Text style={type.headline}>Show all</Text>
        <Text style={type.callout}>Every line you have, from the starting board</Text>
        <View style={styles.actions}>
          {sides.map((s) => (
            <CardButton key={s} title={SIDE_NAMES[s]} label={`Show all ${SIDE_NAMES[s]} lines`} onPress={() => open(s)} />
          ))}
        </View>
      </View>
    </Card>
  );
}

function GroupCard({ item, side }: { item: OpeningGroup; side?: Repertoire }) {
  const rep = item.view;
  const gaps = useGaps(side, item.group);
  const cover = useCoverage(side, item.group);
  const href = encodeURIComponent(item.key);
  const lines = item.group.leaves.length;
  const total = countUserMoves(rep);
  const dueHere = useMemo(() => (side ? dueLeaves(side) : new Set<string>()), [side]);
  const due = item.group.leaves.filter((l) => dueHere.has(l)).length;
  const learned = learnedCount(rep);
  return (
    <Card onPress={() => router.push(`/rep/${href}`)} style={styles.card}>
      <View style={styles.preview} pointerEvents="none">
        <Board fen={openingFen(rep, item.group) ?? mainLineFen(rep)} size={PREVIEW} orientation={rep.side} coordinates={false} />
      </View>
      <View style={styles.body}>
        <Text style={type.headline} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={type.callout}>
          {rep.side === 'w' ? 'White' : 'Black'} · {lines} {lines === 1 ? 'line' : 'lines'} · {total} {total === 1 ? 'move' : 'moves'}
        </Text>
        <Text style={[styles.next, due > 0 && { color: colors.accent, fontWeight: '600' }]}>
          {due > 0 ? `${due} of ${lines} ${lines === 1 ? 'line' : 'lines'} due` : nextDueLabel(rep)}
        </Text>
        {cover ? (
          <Text style={type.callout}>
            Coverage to move {cover.to}: <Text style={styles.cover}>{coverageLabel(cover)}</Text>
          </Text>
        ) : null}
        <View style={{ marginTop: space.xs }}>
          <ProgressBar value={total === 0 ? 0 : learned / total} color={colors.good} />
        </View>
        <View style={styles.actions}>
          <CardButton
            title={gaps ? (gaps.length === 0 ? 'No gaps' : `Gaps (${gaps.length})`) : 'Gaps'}
            label={`Gaps in ${item.title}`}
            disabled={gaps?.length === 0}
            onPress={() => router.push(`/gaps/${href}`)}
          />
        </View>
      </View>
    </Card>
  );
}

function CardButton({ title, label, disabled, onPress }: {
  title: string;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 8 }}
      style={({ pressed }) => [styles.action, disabled && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
    >
      <Text style={styles.actionText}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.xl, paddingTop: space.sm, paddingBottom: space.xxl },
  sideGaps: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, marginBottom: space.md },
  addNew: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    marginTop: space.md,
    paddingVertical: space.xl,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },
  addNewText: { color: colors.accent, fontSize: 16, fontWeight: '700' },
  empty: { alignItems: 'center', gap: space.md, padding: space.xl },
  card: { flexDirection: 'row', gap: space.lg, padding: space.md },
  preview: { width: PREVIEW, height: PREVIEW, borderRadius: radius.sm, overflow: 'hidden' },
  body: { flex: 1, gap: 3, justifyContent: 'center' },
  next: { color: colors.faint, fontSize: 13 },
  cover: { color: colors.text, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  action: { flex: 1, alignItems: 'center', backgroundColor: colors.cardAlt, paddingVertical: 7, borderRadius: radius.pill },
  actionText: { color: colors.text, fontWeight: '700', fontSize: 13 },
});
