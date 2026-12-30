import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { coverageLabel } from '../../book/coverage';
import { useCoverage } from '../../book/useCoverage';
import { useGaps } from '../../book/useGaps';
import { AddLineSheet } from '../../components/AddLineSheet';
import { Board } from '../../components/Board';
import { withBook } from '../../components/BookGate';
import { Knight } from '../../components/Knight';
import { RecommendedOpenings } from '../../components/RecommendedOpenings';
import { SwipeToRemove } from '../../components/SwipeToRemove';
import { Button, Card, ListGroup, ListRow, ProgressBar, ScreenTitle, SectionLabel, Segmented, icons } from '../../components/ui';
import { OpeningGroup, SIDE_IDS, deleteGroup, openingFen, openingGroups } from '../../lib/groups';
import { useMistakes } from '../../lib/mistakesService';
import { ownLinesAmong } from '../../lib/recommended';
import type { Repertoire, Side } from '../../lib/repertoire';
import { mainLineFen } from '../../lib/stats';
import { useRepertoires } from '../../lib/store';
import { colors, radius, space, type } from '../../theme';

const PREVIEW = 84;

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

  const sides = (['w', 'b'] as const).filter((s) => groups.some((g) => g.group.side === s));
  const [wanted, setWanted] = useState<Side>('w');
  // Someone with lines for one colour only sees that one.
  const side = sides.length === 1 ? sides[0] : wanted;
  const shown = groups.filter((g) => g.group.side === side);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        data={shown}
        keyExtractor={(g) => g.key}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
        ListHeaderComponent={
          <>
            <ScreenTitle title="Repertoires" help="repertoires" action={{ icon: icons.add, label: 'Add a line', onPress: () => setCreating(true) }} />
            {sides.length > 1 ? (
              <View style={{ marginBottom: space.lg }}>
                <Segmented options={SIDES} value={side} onChange={setWanted} />
              </View>
            ) : null}
            {shown.length > 0 ? <Summary side={side} rep={get(SIDE_IDS[side])} openings={shown} /> : null}
            {groups.length > 0 ? <MistakesRow /> : null}
            {shown.length > 0 ? <SectionLabel>Openings</SectionLabel> : null}
          </>
        }
        ListEmptyComponent={
          loaded ? (
            <Card style={styles.empty}>
              <Knight size={190} />
              <Text style={type.title}>No lines yet</Text>
              <Text style={type.callout}>
                Play the moves you want to know, as White or as Black. OpeningForge names each opening and groups your lines
                for you.
              </Text>
              <Button title="Add a line" icon={icons.add} onPress={() => setCreating(true)} />
            </Card>
          ) : undefined
        }
        ListFooterComponent={loaded ? <RecommendedOpenings first={side} /> : undefined}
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

const SIDES = [
  { value: 'w' as const, label: 'White' },
  { value: 'b' as const, label: 'Black' },
];

/** One colour in figures, with its gaps (including replies that lead to openings you have no lines for) and every line. */
function Summary({ side, rep, openings }: { side: Side; rep?: Repertoire; openings: OpeningGroup[] }) {
  const gaps = useGaps(rep, undefined);
  const lines = useMemo(() => new Set(openings.flatMap((o) => o.group.leaves)).size, [openings]);
  return (
    <Card style={{ gap: space.lg }}>
      <View style={styles.figures}>
        <Figure value={openings.length} label={openings.length === 1 ? 'Opening' : 'Openings'} />
        <View style={styles.rule} />
        <Figure value={lines} label={lines === 1 ? 'Line' : 'Lines'} />
        <View style={styles.rule} />
        <Figure value={gaps ? gaps.length : '…'} label={gaps?.length === 1 ? 'Gap' : 'Gaps'} accent={!!gaps?.length} />
      </View>
      <View style={styles.pair}>
        <Button title="See all lines" kind="secondary" onPress={() => router.push(`/rep/${SIDE_IDS[side]}?all=1`)} style={{ flex: 1 }} />
        <Button title="Fill gaps" kind="secondary" disabled={!gaps?.length} onPress={() => router.push(`/gaps/${SIDE_IDS[side]}`)} style={{ flex: 1 }} />
      </View>
    </Card>
  );
}

function Figure({ value, label, accent }: { value: number | string; label: string; accent?: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={[styles.figure, accent && { color: colors.accent }]}>{value}</Text>
      <Text style={type.callout}>{label}</Text>
    </View>
  );
}

/** What the mistake check has found so far, or an invitation to run it. */
function MistakesRow() {
  const { loaded, total, checked, mistakes } = useMistakes();
  if (!loaded || total === 0) return null;
  const n = mistakes.length;
  const detail =
    n > 0
      ? `${n} to look at`
      : checked === 0
        ? 'Not run yet'
        : checked < total
          ? `${total - checked} left`
          : 'All good';
  return (
    <View style={{ marginTop: space.md }}>
      <ListGroup>
        <ListRow icon={n > 0 ? icons.mistakes : icons.check} title="Mistake check" detail={detail} onPress={() => router.push('/mistakes')} last />
      </ListGroup>
    </View>
  );
}

function GroupCard({ item, side }: { item: OpeningGroup; side?: Repertoire }) {
  const rep = item.view;
  const gaps = useGaps(side, item.group);
  const cover = useCoverage(side, item.group);
  const href = encodeURIComponent(item.key);
  const lines = item.group.leaves.length;
  return (
    <Card onPress={() => router.push(`/rep/${href}`)} style={styles.card}>
      <View style={styles.preview} pointerEvents="none">
        <Board fen={openingFen(rep, item.group) ?? mainLineFen(rep)} size={PREVIEW} orientation={rep.side} coordinates={false} />
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.headline} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={type.callout}>
              {lines} {lines === 1 ? 'line' : 'lines'}
            </Text>
          </View>
          {gaps && gaps.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${gaps.length} gaps in ${item.title}`}
              onPress={() => router.push(`/gaps/${href}`)}
              hitSlop={10}
              style={({ pressed }) => [styles.gaps, pressed && { opacity: 0.6 }]}
            >
              <Text style={styles.gapsText}>
                {gaps.length} {gaps.length === 1 ? 'gap' : 'gaps'}
              </Text>
            </Pressable>
          ) : null}
        </View>
        {cover ? (
          <View style={{ gap: 6 }}>
            <ProgressBar value={cover.share} />
            <Text style={styles.cover}>
              Covers {coverageLabel(cover)} of games to move {cover.to}
            </Text>
          </View>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.page, paddingTop: space.sm, paddingBottom: space.xxl },
  empty: { gap: space.md, padding: space.xl, overflow: 'hidden' },
  figures: { flexDirection: 'row', alignItems: 'center' },
  figure: { color: colors.text, fontSize: 28, fontWeight: '700', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  rule: { width: StyleSheet.hairlineWidth, height: 34, backgroundColor: colors.border },
  pair: { flexDirection: 'row', gap: space.sm },
  card: { flexDirection: 'row', gap: space.lg, padding: space.md },
  preview: { width: PREVIEW, height: PREVIEW, borderRadius: radius.sm, overflow: 'hidden' },
  body: { flex: 1, gap: space.md, justifyContent: 'center', paddingRight: space.xs },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  gaps: { backgroundColor: colors.accentSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  gapsText: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  cover: { color: colors.muted, fontSize: 13 },
});
