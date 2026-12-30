import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AddActivitySheet, Stepper } from '../../components/AddActivitySheet';
import { withBook } from '../../components/BookGate';
import { useToday } from '../../components/PlanCard';
import { StreakCard } from '../../components/StreakCard';
import { TournamentSheet } from '../../components/TournamentCard';
import { Button, Card, Icon, IconName, ListGroup, ListRow, ProgressBar, ScreenTitle, SectionLabel, icons } from '../../components/ui';
import { ActivityWeek, activityWeek, duration } from '../../lib/activity';
import { FOLLOW_GAMES, followedMoves } from '../../lib/gameScan';
import { refreshGames, useGames, useScan } from '../../lib/gamesService';
import { openingGroups } from '../../lib/groups';
import { weekOf } from '../../lib/practice';
import { usePractice } from '../../lib/practiceService';
import { countdown, phaseOf } from '../../lib/tournament';
import { trainingSummary } from '../../lib/stats';
import { useRepertoires } from '../../lib/store';
import { useWeeklyGoals } from '../../lib/useWeeklyGoals';
import { setGoals, useTraining } from '../../lib/trainingService';
import { colors, radius, space, type } from '../../theme';

export default withBook('Progress', Progress);

function Progress() {
  const day = useToday();
  const { repertoires } = useRepertoires();
  const training = useTraining();
  const practice = usePractice();
  const games = useGames();
  const scan = useScan();
  const goals = useWeeklyGoals();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [planning, setPlanning] = useState(false);
  useFocusEffect(useCallback(() => refreshGames(), []));

  const [week, before] = useMemo(() => {
    const now = new Date(`${day}T12:00:00`);
    return [0, -1].map((w) => activityWeek(training?.activity ?? {}, games.games, games.puzzles, now, w));
  }, [day, training?.activity, games.games, games.puzzles]);
  const openings = useMemo(() => openingGroups(repertoires).length, [repertoires]);
  const summary = useMemo(() => trainingSummary(repertoires), [repertoires]);
  const followed = useMemo(() => followedMoves(scan), [scan]);
  if (!training || !practice || !goals) return <SafeAreaView style={styles.screen} />;

  const drilled = weekOf(practice, new Date(`${day}T12:00:00`)).days.filter((d) => d.lines > 0).length;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenTitle title="Progress" help="progress" action={{ icon: icons.add, label: 'Add games or puzzles', onPress: () => setAdding(true) }} />

        <Card style={styles.card}>
          <View>
            <Text style={type.caption}>This week</Text>
            <Text style={styles.total}>{duration(week.total)}</Text>
            <Text style={type.callout}>{duration(before.total)} last week</Text>
          </View>
          <Bars week={week} />
        </Card>

        <View style={styles.grid}>
          <Amount icon={icons.train} label="Drilling" value={duration(week.drill)} />
          <Amount icon={icons.repertoires} label="Repertoires" value={duration(week.repertoire)} />
          <Amount icon={icons.play} label="Playing here" value={duration(week.play)} />
          <Amount icon={icons.clock} label="Rapid games" value={`${week.rapid.games}`} time={week.rapid.seconds} />
          <Amount icon={icons.race} label="Blitz games" value={`${week.blitz.games}`} time={week.blitz.seconds} />
          <Amount icon={icons.gap} label="Puzzles" value={`${week.puzzles.count}`} time={week.puzzles.seconds} />
        </View>
        {games.username ? null : (
          <View style={{ marginTop: space.md }}>
            <ListGroup>
              <ListRow icon={icons.games} title="Count my Lichess games" onPress={() => router.push('/games')} last />
            </ListGroup>
          </View>
        )}

        <SectionLabel>Weekly goals</SectionLabel>
        <Card style={[styles.card, { marginTop: 0 }]}>
          <Goal label="Days drilled" done={drilled} goal={goals.days} />
          {goals.games > 0 ? <Goal label="Rapid games" done={week.rapid.games} goal={goals.games} /> : null}
          {editing && training.goals.mode === 'fixed' ? (
            <>
              <Stepper label="Days to drill" value={goals.days} min={1} max={7} onChange={(by) => setGoals({ days: goals.days + by })} />
              <Stepper label="Rapid games" value={goals.games} max={50} onChange={(by) => setGoals({ games: goals.games + by })} />
            </>
          ) : null}
          {training.goals.mode === 'fixed' ? (
            <Button title={editing ? 'Done' : 'Change goals'} kind="secondary" onPress={() => setEditing(!editing)} />
          ) : null}
        </Card>

        <SectionLabel>Tournament</SectionLabel>
        {phaseOf(training.tournament, day) ? (
          <ListGroup>
            <ListRow
              icon={icons.tournament}
              title={training.tournament!.name}
              detail={countdown(training.tournament!.day, day)}
              onPress={() => setPlanning(true)}
              last
            />
          </ListGroup>
        ) : (
          <ListGroup>
            <ListRow icon={icons.tournament} title="Add a tournament" onPress={() => setPlanning(true)} last />
          </ListGroup>
        )}

        <StreakCard />

        {followed ? (
          <>
            <SectionLabel>In your games</SectionLabel>
            <Card style={{ gap: space.xs }}>
              <Text style={type.headline}>You follow your lines for {followed.now.toFixed(1)} moves</Text>
              <Text style={type.callout}>
                Average of your last {FOLLOW_GAMES} games.{followed.before === null ? '' : ` It was ${followed.before.toFixed(1)} in the ${FOLLOW_GAMES} before.`}
              </Text>
            </Card>
          </>
        ) : null}

        {summary.total > 0 ? (
          <>
            <SectionLabel>Your repertoires</SectionLabel>
            <View style={styles.stats}>
              <Stat value={openings} label={openings === 1 ? 'Opening' : 'Openings'} />
              <Stat value={summary.learned} label="Learned" />
              <Stat value={summary.total} label="Moves" />
            </View>
          </>
        ) : null}
      </ScrollView>
      <TournamentSheet visible={planning} onClose={() => setPlanning(false)} tournament={training.tournament} today={day} />
      <AddActivitySheet visible={adding} onClose={() => setAdding(false)} lichess={!!games.username} />
    </SafeAreaView>
  );
}

/** One kind of training this week. Games and puzzles have a number, and their time beside the label. */
function Amount({ icon, label, value, time = 0 }: { icon: IconName; label: string; value: string; time?: number }) {
  return (
    <View style={styles.amount}>
      <Icon name={icon} size={16} color={colors.accent} />
      <Text style={styles.amountValue}>{value}</Text>
      <Text style={styles.amountLabel} numberOfLines={1}>
        {label}
      </Text>
      {time >= 30 ? <Text style={[styles.amountLabel, { color: colors.faint }]}>{duration(time)}</Text> : null}
    </View>
  );
}

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const BAR = 72;

function Bars({ week }: { week: ActivityWeek }) {
  const most = Math.max(...week.days.map((d) => d.seconds), 1);
  return (
    <View style={styles.bars}>
      {week.days.map((d, i) => (
        <View key={d.key} style={styles.barColumn} accessible accessibilityLabel={`${d.key}: ${duration(d.seconds)}`}>
          <View style={styles.barSpace}>
            <View
              style={[
                styles.bar,
                { height: d.seconds > 0 ? Math.max(4, (BAR * d.seconds) / most) : 3 },
                d.seconds > 0 && { backgroundColor: d.when === 'today' ? colors.accent : colors.muted },
              ]}
            />
          </View>
          <Text style={[styles.letter, d.when === 'today' && { color: colors.text }]}>{LETTERS[i]}</Text>
        </View>
      ))}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={[type.body, { flex: 1 }]}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

function Goal({ label, done, goal }: { label: string; done: number; goal: number }) {
  return (
    <View style={{ gap: space.sm }}>
      <Row label={label} value={`${done} of ${goal}`} />
      <ProgressBar value={done / goal} />
    </View>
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
  content: { padding: space.page, paddingTop: space.sm, paddingBottom: space.xxl },
  card: { gap: space.lg, padding: space.xl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  amount: { flexGrow: 1, flexBasis: '30%', backgroundColor: colors.card, borderRadius: radius.md, padding: space.md, gap: 2 },
  amountValue: { color: colors.text, fontSize: 18, fontWeight: '700', marginTop: space.sm, fontVariant: ['tabular-nums'] },
  amountLabel: { color: colors.muted, fontSize: 13 },
  total: { ...type.title, fontSize: 30, marginTop: space.xs },
  bars: { flexDirection: 'row', gap: space.sm },
  barColumn: { flex: 1, alignItems: 'center', gap: 6 },
  barSpace: { height: BAR, justifyContent: 'flex-end', alignSelf: 'stretch' },
  bar: { borderRadius: 4, backgroundColor: colors.cardAlt },
  letter: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center' },
  value: { ...type.body, color: colors.muted, fontVariant: ['tabular-nums'] },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: { flex: 1, alignItems: 'flex-start', gap: 2, paddingVertical: space.md },
  statValue: { color: colors.text, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
