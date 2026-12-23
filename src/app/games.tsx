import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Button, Card, ListGroup, ListRow, ProgressBar, SectionLabel, SideDot, icons } from '../components/ui';
import { Departure, bringBack, practisedSince } from '../lib/gameScan';
import { MAX_GAMES, checkGames, disconnect, setBullet, setUsername, useGames, useScan } from '../lib/gamesService';
import { SIDE_IDS, SIDE_NAMES } from '../lib/groups';
import { cleanUsername } from '../lib/lichess';
import { Side, moveLabel } from '../lib/repertoire';
import { useRepertoires } from '../lib/store';
import { colors, radius, space, type } from '../theme';

const SHOWN = 10;
const RESULT = { win: 'won', draw: 'drew', loss: 'lost' } as const;
const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Where the user's recent Lichess games left their lines, with drills for the moves they missed. */
export default function Games() {
  const s = useGames();
  if (!s.loaded) return <View style={styles.screen} />;
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {s.username ? <Results username={s.username} /> : <Connect />}
      </ScrollView>
    </SafeAreaView>
  );
}

function Connect() {
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const go = () => {
    const name = cleanUsername(text);
    setBad(!name);
    if (name) setUsername(name);
  };
  return (
    <Card style={{ gap: space.md }}>
      <Text style={type.title}>Check your real games</Text>
      <Text style={type.callout}>
        Enter your Lichess username. OpeningForge reads your last {MAX_GAMES} games, shows where you left your lines, and drills the
        moves you missed.
      </Text>
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={(t) => (setText(t), setBad(false))}
        placeholder="Lichess username"
        placeholderTextColor={colors.faint}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        returnKeyType="go"
        onSubmitEditing={go}
        accessibilityLabel="Lichess username"
      />
      {bad ? <Text style={styles.error}>That doesn't look like a Lichess username.</Text> : null}
      <Button title="Check my games" onPress={go} disabled={!text.trim()} />
      <Text style={styles.note}>
        No password or login: these are games anyone can see on Lichess. Only the username is sent to Lichess, and your lines stay on
        this phone.
      </Text>
    </Card>
  );
}

function Results({ username }: { username: string }) {
  const s = useGames();
  const scan = useScan();
  const yours = scan?.departures.filter((d) => d.by === 'you') ?? [];
  const theirs = scan?.departures.filter((d) => d.by === 'opponent') ?? [];

  const change = () =>
    Alert.alert('Use a different account?', `This removes ${username} and its games from the app. Your lines are not affected.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: disconnect },
    ]);

  return (
    <>
      <Card style={{ gap: space.md }}>
        {scan && scan.compared > 0 ? (
          <>
            <Text style={type.title}>
              You kept to your lines in {scan.followed} of {plural(scan.compared, 'game')}
            </Text>
            <ProgressBar value={scan.followed / scan.compared} color={colors.good} />
          </>
        ) : scan ? (
          <Text style={type.headline}>
            {s.games.length === 0 ? 'No recent games found' : 'Add some lines first, then your games can be compared with them'}
          </Text>
        ) : null}
        {s.checking ? (
          <Text style={type.callout}>
            {s.checking.total ? `Reading game ${s.checking.done} of ${s.checking.total}…` : 'Getting your games from Lichess…'}
          </Text>
        ) : s.checkedAt ? (
          <Text style={type.callout}>
            {plural(s.games.length, 'recent game')} by {username}
            {scan?.skipped && scan.compared ? `. ${scan.skipped} skipped: no lines for that colour yet` : ''}
          </Text>
        ) : null}
        {s.error ? <Text style={styles.error}>{s.error}</Text> : null}
        <Button title="Check for new games" kind="secondary" loading={!!s.checking} onPress={() => void checkGames()} />
      </Card>

      {(['w', 'b'] as const).map((side) => (
        <Yours key={side} side={side} list={yours.filter((d) => d.side === side)} />
      ))}

      {theirs.length > 0 ? (
        <>
          <SectionLabel>Moves you had no answer to</SectionLabel>
          <DepartureList list={theirs} />
        </>
      ) : null}

      <SectionLabel>Settings</SectionLabel>
      <ListGroup>
        <ListRow
          title="Include bullet games"
          right={
            <Switch
              value={s.bullet}
              disabled={!!s.checking}
              onValueChange={setBullet}
              trackColor={{ true: colors.good, false: colors.cardAlt }}
              accessibilityLabel="Include bullet games"
            />
          }
        />
        <ListRow title="Lichess account" detail={username} onPress={change} last />
      </ListGroup>
    </>
  );
}

/** Games where you had a move prepared for this side and played another. */
function Yours({ side, list }: { side: Side; list: Departure[] }) {
  const { get, update } = useRepertoires();
  const rep = get(SIDE_IDS[side]);
  if (!rep || list.length === 0) return null;
  const todo = list.filter((d) => !practisedSince(rep, d));
  const drill = (ds: Departure[]) => {
    update(rep.id, (r) => bringBack(r, ds.flatMap((d) => d.expected)));
    router.push(`/drill/${rep.id}?focus=${encodeURIComponent([...new Set(ds.map((d) => d.nodeId))].join(','))}`);
  };
  return (
    <>
      <SectionLabel>{`You left your ${SIDE_NAMES[side]} lines`}</SectionLabel>
      {todo.length > 0 ? (
        <Button
          title={todo.length === 1 ? 'Drill this line' : `Drill these ${todo.length} lines`}
          icon={icons.play}
          onPress={() => drill(todo)}
          style={{ marginBottom: space.sm }}
        />
      ) : null}
      <DepartureList list={list} onDrill={(d) => drill([d])} />
    </>
  );
}

function DepartureList({ list, onDrill }: { list: Departure[]; onDrill?: (d: Departure) => void }) {
  const [all, setAll] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      {(all ? list : list.slice(0, SHOWN)).map((d) => (
        <DepartureCard key={d.key} d={d} onDrill={onDrill} />
      ))}
      {list.length > SHOWN ? (
        <Button title={all ? 'Show fewer' : `Show all ${list.length}`} kind="ghost" onPress={() => setAll((v) => !v)} />
      ) : null}
    </View>
  );
}

function DepartureCard({ d, onDrill }: { d: Departure; onDrill?: (d: Departure) => void }) {
  const { get } = useRepertoires();
  const rep = get(SIDE_IDS[d.side]);
  if (!rep) return null;
  const ply = d.sans.length;
  const latest = d.games[0];
  const prepared = [...new Set(d.expected.map((id) => rep.nodes[id]?.san).filter(Boolean))].join(' or ');
  const edit = () => router.push(`/rep/${rep.id}?at=${encodeURIComponent(d.nodeId)}&play=${d.uci}`);
  const view = () => void Linking.openURL(`https://lichess.org/${latest.id}${d.side === 'b' ? '/black' : ''}#${ply}`);
  return (
    <Card style={{ gap: space.sm }}>
      <View style={styles.head}>
        <SideDot side={d.side} />
        <Text style={[type.caption, { flex: 1 }]} numberOfLines={1}>
          {d.opening ?? SIDE_NAMES[d.side]}
        </Text>
        {onDrill && practisedSince(rep, d) ? <Badge label="Practised since" tone="good" /> : null}
        {d.games.length > 1 ? <Badge label={plural(d.games.length, 'game')} /> : null}
      </View>
      <Text style={styles.line}>
        {d.sans.slice(0, -1).map((san, i) => `${moveLabel(i + 1, san, i === 0)} `).join('')}
        <Text style={{ color: onDrill ? colors.bad : colors.text, fontWeight: '700' }}>
          {moveLabel(ply, d.sans[ply - 1], ply === 1)}
        </Text>
      </Text>
      {onDrill ? (
        <Text style={type.body}>
          Your line: <Text style={{ color: colors.good, fontWeight: '700' }}>{prepared}</Text>
        </Text>
      ) : null}
      <Text style={type.callout}>
        {day(latest.playedAt)} · {RESULT[latest.result]} against {latest.opponent} ({latest.speed})
      </Text>
      <View style={styles.actions}>
        {onDrill ? <Small title="Drill" onPress={() => onDrill(d)} /> : null}
        <Small title={onDrill ? `Add ${d.sans[ply - 1]}` : 'Add an answer'} onPress={edit} />
        <Small title="View game" onPress={view} />
      </View>
    </Card>
  );
}

const Small = ({ title, onPress }: { title: string; onPress: () => void }) => (
  <Button title={title} kind="secondary" onPress={onPress} style={styles.small} />
);

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: space.xxl },
  input: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 16,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  error: { color: colors.bad, fontSize: 14, lineHeight: 20 },
  note: { color: colors.faint, fontSize: 13, lineHeight: 18 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  line: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  small: { flex: 1, minHeight: 40, paddingHorizontal: space.xs },
});
