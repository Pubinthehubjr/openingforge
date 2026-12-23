import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AddLineSheet } from '../../components/AddLineSheet';
import { Button, Card, Icon, ProgressBar, ProgressRing, ScreenTitle, SectionLabel, SideDot, icons } from '../../components/ui';
import { formatOneIn } from '../../book/bookView';
import { useGaps } from '../../book/useGaps';
import { practisedSince } from '../../lib/gameScan';
import { useGames, useScan } from '../../lib/gamesService';
import { SIDE_IDS, openingGroups } from '../../lib/groups';
import { Repertoire, countUserMoves, moveLabel } from '../../lib/repertoire';
import { learnedCount, relativeTime, trainingSummary } from '../../lib/stats';
import { useRepertoires } from '../../lib/store';
import { colors, space, type } from '../../theme';

function today(): string {
  return new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function Train() {
  const { repertoires, loaded, get } = useRepertoires();
  const [creating, setCreating] = useState(false);
  const groups = useMemo(() => openingGroups(repertoires), [repertoires]);
  const summary = useMemo(() => trainingSummary(repertoires, Date.now(), groups.map((g) => g.view)), [repertoires, groups]);
  const progress = summary.total === 0 ? 0 : summary.learned / summary.total;
  const first = summary.dueRepertoires[0];

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenTitle title="Train" subtitle={today()} />

        {!loaded ? null : summary.total === 0 ? (
          <Card style={styles.hero}>
            <View style={styles.emptyIcon}>
              <Icon name={icons.repertoires} size={26} color={colors.accent} />
            </View>
            <Text style={type.title}>Build your first repertoire</Text>
            <Text style={type.callout}>
              Play the moves you want to know on the board. OpeningForge then quizzes you on them, bringing each move back just
              before you would forget it.
            </Text>
            <Button title="Add your first line" icon={icons.add} onPress={() => setCreating(true)} style={{ marginTop: space.sm }} />
          </Card>
        ) : summary.due > 0 && first ? (
          <Card style={styles.hero}>
            <View style={styles.heroRow}>
              <View style={{ flex: 1 }}>
                <Text style={type.caption}>Due today</Text>
                <Text style={type.number}>{summary.due}</Text>
                <Text style={type.callout}>
                  {summary.due === 1 ? 'move' : 'moves'} to review · about {summary.minutes} min
                </Text>
              </View>
              <ProgressRing value={progress} size={84} stroke={8}>
                <Text style={styles.ringText}>{Math.round(progress * 100)}%</Text>
                <Text style={styles.ringLabel}>learned</Text>
              </ProgressRing>
            </View>
            <Button
              title={summary.dueRepertoires.length > 1 ? `Start with ${first.rep.name}` : 'Start training'}
              icon={icons.play}
              onPress={() => router.push(`/drill/${encodeURIComponent(first.rep.id)}`)}
            />
          </Card>
        ) : (
          <Card style={styles.hero}>
            <View style={styles.heroRow}>
              <View style={{ flex: 1, gap: space.xs }}>
                <Icon name={icons.check} size={30} color={colors.good} />
                <Text style={type.title}>All caught up</Text>
                <Text style={type.callout}>
                  {summary.nextReview ? `Your next review is ${relativeTime(summary.nextReview)}.` : 'Add moves to start training.'}
                </Text>
              </View>
              <ProgressRing value={progress} size={84} stroke={8} color={colors.good}>
                <Text style={styles.ringText}>{Math.round(progress * 100)}%</Text>
                <Text style={styles.ringLabel}>learned</Text>
              </ProgressRing>
            </View>
          </Card>
        )}

        {loaded && summary.total > 0 ? <NextGap white={get(SIDE_IDS.w)} black={get(SIDE_IDS.b)} /> : null}

        {loaded && summary.total > 0 ? <GamesCard white={get(SIDE_IDS.w)} black={get(SIDE_IDS.b)} /> : null}

        {summary.dueRepertoires.length > 0 ? (
          <>
            <SectionLabel>By opening</SectionLabel>
            <View style={{ gap: space.sm }}>
              {summary.dueRepertoires.map(({ rep, due }) => {
                const total = countUserMoves(rep);
                return (
                  <Card key={rep.id} onPress={() => router.push(`/drill/${encodeURIComponent(rep.id)}`)} style={styles.repRow}>
                    <SideDot side={rep.side} />
                    <View style={{ flex: 1, gap: 6 }}>
                      <View style={styles.repHead}>
                        <Text style={[type.headline, { flex: 1 }]} numberOfLines={1}>
                          {rep.name}
                        </Text>
                        <Text style={styles.dueText}>{due} due</Text>
                      </View>
                      <ProgressBar value={total === 0 ? 0 : learnedCount(rep) / total} />
                    </View>
                    <Icon name={icons.chevron} size={13} color={colors.faint} />
                  </Card>
                );
              })}
            </View>
          </>
        ) : null}

        {summary.total > 0 ? (
          <>
            <SectionLabel>Your progress</SectionLabel>
            <View style={styles.stats}>
              <Stat value={groups.length} label={groups.length === 1 ? 'Opening' : 'Openings'} />
              <Stat value={summary.learned} label="Learned" />
              <Stat value={summary.total} label="Moves" />
            </View>
          </>
        ) : null}
      </ScrollView>
      <AddLineSheet visible={creating} onClose={() => setCreating(false)} />
    </SafeAreaView>
  );
}

/** The most common gap across all your lines, White or Black, with a button that opens it. */
function NextGap({ white, black }: { white?: Repertoire; black?: Repertoire }) {
  const whiteGaps = useGaps(white, undefined);
  const blackGaps = useGaps(black, undefined);
  if (!whiteGaps || !blackGaps) return null;
  const w = whiteGaps[0];
  const b = blackGaps[0];
  const next = w && (!b || w.chance >= b.chance) ? { gap: w, side: 'w' as const } : b ? { gap: b, side: 'b' as const } : null;
  if (!next) return null;
  const { gap, side } = next;
  const total = whiteGaps.length + blackGaps.length;
  const open = () => {
    const play = gap.uci ? `&play=${gap.uci}` : '';
    router.push(`/rep/${SIDE_IDS[side]}?at=${encodeURIComponent(gap.nodeId)}${play}`);
  };
  return (
    <Card style={styles.gap}>
      <View style={styles.repHead}>
        <SideDot side={side} />
        <Text style={[type.caption, { flex: 1 }]}>Next gap · {total} in all</Text>
      </View>
      <Text style={styles.gapLine}>{gap.sans.map((san, i) => moveLabel(i + 1, san, i === 0)).join(' ')}</Text>
      <Text style={type.callout}>
        {gap.kind === 'reply' ? 'No answer prepared' : 'Your move is missing'} · you'd meet this in{' '}
        {formatOneIn(Math.max(1, Math.round(1 / gap.chance)))} games
      </Text>
      <Button title="Go to next gap" kind="secondary" icon={icons.chevron} onPress={open} />
    </Card>
  );
}

/** Whether recent Lichess games left your lines, or an invitation to set that up. */
function GamesCard({ white, black }: { white?: Repertoire; black?: Repertoire }) {
  const { username, loaded, checking } = useGames();
  const scan = useScan();
  if (!loaded) return null;
  const missed = (scan?.departures ?? []).filter((d) => {
    const rep = d.side === 'w' ? white : black;
    return d.by === 'you' && rep && !practisedSince(rep, d);
  });
  const games = missed.reduce((n, d) => n + d.games.length, 0);
  const text = !username
    ? 'See where your Lichess games left your lines, and drill the moves you missed.'
    : games > 0
      ? `You left your lines in ${games} recent ${games === 1 ? 'game' : 'games'}. Drill the ${missed.length === 1 ? 'move' : 'moves'} you missed.`
      : checking || !scan
        ? 'Checking your recent games…'
        : 'No missed moves left to drill from your recent games.';
  return (
    <Card style={styles.gap} onPress={() => router.push('/games')}>
      <View style={styles.repHead}>
        <Icon name={icons.games} size={14} color={games > 0 ? colors.accent : colors.muted} />
        <Text style={[type.caption, { flex: 1 }]}>Your games</Text>
        <Icon name={icons.chevron} size={13} color={colors.faint} />
      </View>
      <Text style={type.body}>{text}</Text>
    </Card>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <Card style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={type.callout}>{label}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.xl, paddingTop: space.sm, paddingBottom: space.xxl },
  hero: { gap: space.lg, padding: space.xl },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringText: { color: colors.text, fontSize: 17, fontWeight: '800' },
  ringLabel: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  repRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  repHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dueText: { color: colors.accent, fontWeight: '700', fontSize: 14 },
  gap: { gap: space.sm, marginTop: space.lg },
  gapLine: { color: colors.text, fontSize: 16, fontWeight: '600', lineHeight: 22 },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: { flex: 1, alignItems: 'flex-start', gap: 2, paddingVertical: space.md },
  statValue: { color: colors.text, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
