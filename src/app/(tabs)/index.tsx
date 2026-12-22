import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AddLineSheet } from '../../components/AddLineSheet';
import { Button, Card, Icon, ProgressBar, ProgressRing, ScreenTitle, SectionLabel, SideDot, icons } from '../../components/ui';
import { openingGroups } from '../../lib/groups';
import { countUserMoves } from '../../lib/repertoire';
import { learnedCount, relativeTime, trainingSummary } from '../../lib/stats';
import { useRepertoires } from '../../lib/store';
import { colors, space, type } from '../../theme';

function today(): string {
  return new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function Train() {
  const { repertoires, loaded } = useRepertoires();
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
  stats: { flexDirection: 'row', gap: space.sm },
  stat: { flex: 1, alignItems: 'flex-start', gap: 2, paddingVertical: space.md },
  statValue: { color: colors.text, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
