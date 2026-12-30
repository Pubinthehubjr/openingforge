import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { settingsAction, withBook } from '../../components/BookGate';
import { GoalSetup } from '../../components/GoalSetup';
import { PlanCard, usePlan, useToday } from '../../components/PlanCard';
import { TournamentCard } from '../../components/TournamentCard';
import { TroubleCard } from '../../components/TroubleCard';
import { AddLineSheet } from '../../components/AddLineSheet';
import { Button, Card, Icon, ScreenTitle, SideDot, icons } from '../../components/ui';
import { formatOneIn } from '../../book/bookView';
import { gapPath, useNextGap } from '../../book/useNextGap';
import { activityWeek, duration } from '../../lib/activity';
import { addExample } from '../../lib/example';
import { practisedSince } from '../../lib/gameScan';
import { useGames, useScan } from '../../lib/gamesService';
import { SIDE_IDS } from '../../lib/groups';
import type { PlanTask } from '../../lib/plan';
import { streak, weekOf } from '../../lib/practice';
import { usePractice } from '../../lib/practiceService';
import type { Repertoire } from '../../lib/repertoire';
import { trainingSummary } from '../../lib/stats';
import { useRepertoires } from '../../lib/store';
import { useWeeklyGoals } from '../../lib/useWeeklyGoals';
import { useTraining } from '../../lib/trainingService';
import { colors, space, type } from '../../theme';

function today(): string {
  return new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export default withBook('Home', Home);

function Home() {
  const { repertoires, loaded, get, update } = useRepertoires();
  const [creating, setCreating] = useState(false);
  const day = useToday();
  const training = useTraining();
  const plan = usePlan(day);
  const has = (kind: PlanTask['kind']) => !!plan?.tasks.some((t) => t.task.kind === kind);
  const summary = useMemo(() => trainingSummary(repertoires), [repertoires]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenTitle title="Home" subtitle={today()} help="index" action={settingsAction} />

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
            <Button title="Try an example opening" kind="secondary" onPress={() => update(SIDE_IDS.w, (r) => addExample(r))} />
          </Card>
        ) : training && !training.goals.mode ? (
          <GoalSetup />
        ) : plan ? (
          <PlanCard plan={plan} due={summary.due} day={day} />
        ) : null}

        {loaded && summary.total > 0 && training?.tournament ? <TournamentCard tournament={training.tournament} today={day} /> : null}

        {loaded && summary.total > 0 ? <WeekCard day={day} /> : null}

        {loaded && !has('trouble') ? <TroubleCard /> : null}

        {loaded && summary.total > 0 && !has('gap') ? <NextGapCard /> : null}

        {loaded && summary.total > 0 && !has('missed') ? <GamesCard white={get(SIDE_IDS.w)} black={get(SIDE_IDS.b)} /> : null}
      </ScrollView>
      <AddLineSheet visible={creating} onClose={() => setCreating(false)} />
    </SafeAreaView>
  );
}

/** This week in a line, and the way to the rest of it. */
function WeekCard({ day }: { day: string }) {
  const training = useTraining();
  const practice = usePractice();
  const { games, puzzles } = useGames();
  const goals = useWeeklyGoals();
  if (!training || !practice || !goals) return null;
  const now = new Date(`${day}T12:00:00`);
  const week = activityWeek(training.activity, games, puzzles, now);
  const drilled = weekOf(practice, now).days.filter((d) => d.lines > 0).length;
  const days = streak(practice, now);
  return (
    <Card style={styles.gap} onPress={() => router.push('/progress')}>
      <View style={styles.repHead}>
        <Icon name={icons.progress} size={14} color={colors.accent} />
        <Text style={[type.caption, { flex: 1 }]}>This week</Text>
        <Icon name={icons.chevron} size={13} color={colors.faint} />
      </View>
      <Text style={type.body}>
        {[`Drilled ${drilled} of ${goals.days} days`, duration(week.total), days > 1 ? `${days}-day streak` : null].filter(Boolean).join(' · ')}
      </Text>
    </Card>
  );
}

/** The most common gap across all your lines, with a button that opens it. */
function NextGapCard() {
  const next = useNextGap();
  if (!next) return null;
  return (
    <Card style={styles.gap}>
      <View style={styles.repHead}>
        <SideDot side={next.side} />
        <Text style={[type.caption, { flex: 1 }]}>Next gap · {next.total} in all</Text>
      </View>
      <Text style={styles.gapLine}>{next.title}</Text>
      <Text style={type.callout}>
        {next.gap.kind === 'reply' ? 'No answer prepared' : 'Your move is missing'} · you'd meet this in{' '}
        {formatOneIn(Math.max(1, Math.round(1 / next.gap.chance)))} games
      </Text>
      <Button title="Go to next gap" kind="secondary" icon={icons.chevron} onPress={() => router.push(gapPath(next))} />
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

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.xl, paddingTop: space.sm, paddingBottom: space.xxl },
  hero: { gap: space.lg, padding: space.xl },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  gap: { gap: space.sm, marginTop: space.lg },
  gapLine: { color: colors.text, fontSize: 16, fontWeight: '600', lineHeight: 22 },
});
