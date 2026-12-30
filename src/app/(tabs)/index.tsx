import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { gapPath, useNextGap } from '../../book/useNextGap';
import { AddLineSheet } from '../../components/AddLineSheet';
import { settingsAction, withBook } from '../../components/BookGate';
import { GoalSetup } from '../../components/GoalSetup';
import { Knight } from '../../components/Knight';
import { PlanCard, usePlan, useToday } from '../../components/PlanCard';
import { TournamentSheet } from '../../components/TournamentCard';
import { WeekStrip } from '../../components/WeekStrip';
import { Button, Card, Icon, IconName, ScreenTitle, icons } from '../../components/ui';
import { addExample } from '../../lib/example';
import { practisedSince } from '../../lib/gameScan';
import { useGames, useScan } from '../../lib/gamesService';
import { SIDE_IDS } from '../../lib/groups';
import { streak } from '../../lib/practice';
import { usePractice } from '../../lib/practiceService';
import type { Repertoire } from '../../lib/repertoire';
import { trainingSummary } from '../../lib/stats';
import { useRepertoires } from '../../lib/store';
import { daysUntil, phaseOf } from '../../lib/tournament';
import { useTraining } from '../../lib/trainingService';
import { troubleSpots } from '../../lib/trouble';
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
  const summary = useMemo(() => trainingSummary(repertoires), [repertoires]);

  const practice = usePractice();
  const now = new Date(`${day}T12:00:00`);
  const days = practice ? streak(practice, now) : 0;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenTitle
          title="Today"
          subtitle={today()}
          help="index"
          action={settingsAction}
          extra={
            days > 0 ? (
              <View style={styles.streak} accessible accessibilityLabel={`${days}-day streak`}>
                <Icon name={icons.streak} size={14} color={colors.accent} />
                <Text style={styles.streakText}>{days}</Text>
              </View>
            ) : null
          }
        />

        {loaded && practice && summary.total > 0 ? <WeekStrip practice={practice} now={now} onPress={() => router.push('/progress')} /> : null}

        <View style={{ height: space.xl }} />
        {!loaded ? null : summary.total === 0 ? (
          <Card style={styles.hero}>
            <Knight size={210} />
            <Text style={[type.title, { maxWidth: '70%' }]}>Build your first repertoire</Text>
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

        {loaded && summary.total > 0 ? <Tiles white={get(SIDE_IDS.w)} black={get(SIDE_IDS.b)} day={day} /> : null}
      </ScrollView>
      <AddLineSheet visible={creating} onClose={() => setCreating(false)} />
    </SafeAreaView>
  );
}

/** The rest at a glance: what keeps going wrong, the gaps, recent games and the next tournament. */
function Tiles({ white, black, day }: { white?: Repertoire; black?: Repertoire; day: string }) {
  const { repertoires } = useRepertoires();
  const spots = useMemo(() => troubleSpots(repertoires).length, [repertoires]);
  const gap = useNextGap();
  const { username, checking } = useGames();
  const scan = useScan();
  const tournament = useTraining()?.tournament ?? null;
  const [planning, setPlanning] = useState(false);
  const coming = phaseOf(tournament, day) !== null;
  const left = coming ? daysUntil(tournament!.day, day) : 0;
  const missed = (scan?.departures ?? [])
    .filter((d) => {
      const rep = d.side === 'w' ? white : black;
      return d.by === 'you' && rep && !practisedSince(rep, d);
    })
    .reduce((n, d) => n + d.games.length, 0);
  return (
    <View style={styles.tiles}>
      <View style={styles.pair}>
        <Tile
          icon={icons.trouble}
          value={spots}
          label={spots === 1 ? 'Trouble spot' : 'Trouble spots'}
          detail={spots ? 'Moves you keep missing' : 'Nothing going wrong'}
          onPress={spots ? () => router.push('/drill/trouble') : undefined}
        />
        <Tile
          icon={icons.gap}
          value={gap ? gap.total : gap === null ? 0 : '…'}
          label={gap?.total === 1 ? 'Gap' : 'Gaps'}
          detail={gap ? `Next: ${gap.title}` : gap === null ? 'Every reply has an answer' : ' '}
          onPress={gap ? () => router.push(gapPath(gap)) : undefined}
        />
      </View>
      <View style={styles.pair}>
        <Tile
          icon={icons.games}
          value={username ? (checking && !scan ? '…' : missed) : '–'}
          label={username ? (missed === 1 ? 'Game off your lines' : 'Games off your lines') : 'Your games'}
          detail={username ? (missed ? 'Drill what you missed' : 'You kept to your lines') : 'Connect Lichess'}
          onPress={() => router.push('/games')}
        />
        <Tile
          icon={icons.tournament}
          value={coming ? (left === 0 ? 'Today' : left) : '–'}
          label={coming ? (left === 0 ? tournament!.name : left === 1 ? 'Day to go' : 'Days to go') : 'Tournament'}
          detail={coming ? (left === 0 ? 'Good luck!' : tournament!.name) : 'Add a date to prepare for'}
          onPress={() => setPlanning(true)}
        />
      </View>
      <TournamentSheet visible={planning} onClose={() => setPlanning(false)} tournament={tournament} today={day} />
    </View>
  );
}

function Tile({ icon, value, label, detail, onPress }: { icon: IconName; value: number | string; label: string; detail: string; onPress?: () => void }) {
  return (
    <Card onPress={onPress} style={styles.tile}>
      <View style={styles.tileHead}>
        <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
        <Icon name={icon} size={18} color={onPress ? colors.accent : colors.faint} />
      </View>
      <Text style={styles.tileLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[type.callout, { fontSize: 13 }]} numberOfLines={2}>
        {detail}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.page, paddingTop: space.sm, paddingBottom: space.xxl },
  hero: { gap: space.lg, padding: space.xl, overflow: 'hidden' },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 38, paddingHorizontal: 13, borderRadius: 19, backgroundColor: colors.card, marginRight: space.sm },
  streakText: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  tiles: { gap: space.md, marginTop: space.md },
  pair: { flexDirection: 'row', gap: space.md },
  tile: { flex: 1, gap: 2, minHeight: 124 },
  tileHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.sm, marginBottom: space.xs },
  tileValue: { flexShrink: 1, color: colors.text, fontSize: 32, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  tileLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
});
