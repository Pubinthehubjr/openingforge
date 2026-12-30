import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheckingGames, OpponentSearch } from '../components/OpponentSearch';
import { Button, Card, ListGroup, ListRow, SectionLabel, SideDot, icons } from '../components/ui';
import type { Departure } from '../lib/gameScan';
import { SIDE_IDS } from '../lib/groups';
import { Choice, scout, usualRating } from '../lib/opponent';
import { Opponent, addOpponent, removeOpponent, useOpponents } from '../lib/opponentService';
import { moveLabel } from '../lib/repertoire';
import { useRepertoires } from '../lib/store';
import { colors, space, type } from '../theme';

const SHOWN = 8;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const percent = (share: number) => `${Math.round(100 * share)}%`;

/** Scouting a Lichess player: what they play, what the user has no answer to, and sparring against them. */
export default function OpponentPage() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { loaded, list } = useOpponents();
  const opponent = list.find((o) => o.id === id);
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: opponent?.name ?? 'Opponent' }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!loaded ? null : opponent ? <Scouted opponent={opponent} /> : <Find list={list} />}
      </ScrollView>
    </SafeAreaView>
  );
}

function Find({ list }: { list: Opponent[] }) {
  return (
    <>
      <OpponentSearch title="Prepare for an opponent" onFound={(id) => router.setParams({ id })} />
      {list.length > 0 ? (
        <>
          <SectionLabel>Opponents</SectionLabel>
          <ListGroup>
            {list.map((o, i) => (
              <ListRow key={o.id} title={o.name} detail={plural(o.games.length, 'game')} onPress={() => router.setParams({ id: o.id })} last={i === list.length - 1} />
            ))}
          </ListGroup>
        </>
      ) : null}
    </>
  );
}

function Scouted({ opponent }: { opponent: Opponent }) {
  const { repertoires } = useRepertoires();
  const { checking, error } = useOpponents();
  const [all, setAll] = useState(false);
  const { opens, answers, unready } = useMemo(() => scout(opponent.games, repertoires), [opponent, repertoires]);
  const rating = usualRating(opponent.games);
  const hasLines = repertoires.some((r) => r.nodes.root.children.length > 0);
  const shown = all ? unready : unready.slice(0, SHOWN);

  const remove = () =>
    Alert.alert(`Remove ${opponent.name}?`, 'Their games are deleted from this phone. You can add them again later.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => (router.back(), removeOpponent(opponent.id)) },
    ]);

  return (
    <>
      <Card style={{ gap: space.md }}>
        <Text style={type.title}>{opponent.name}</Text>
        <Text style={type.callout}>
          {[rating ? `About ${rating} on Lichess` : null, plural(opponent.games.length, 'recent game')].filter(Boolean).join(' · ')}
        </Text>
        <Button title="Spar against them" icon={icons.play} disabled={!hasLines} onPress={() => router.navigate(`/spar?opponent=${opponent.id}`)} />
        {hasLines ? null : <Text style={type.callout}>Add some lines first: you play yours against theirs.</Text>}
      </Card>

      {opens.length > 0 || answers.length > 0 ? (
        <>
          <SectionLabel>What they play</SectionLabel>
          <Card style={{ gap: space.lg }}>
            {opens.length > 0 ? <Usual side="w" label="As White they start with" choices={opens} /> : null}
            {answers.map((a) => (
              <Usual key={a.to} side="b" label={`Against your 1. ${a.to} they play`} choices={a.choices} />
            ))}
          </Card>
        </>
      ) : null}

      {hasLines ? (
        <>
          <SectionLabel>Moves you have no answer to</SectionLabel>
          {unready.length === 0 ? (
            <Card>
              <Text style={type.body}>None. Your lines have an answer to everything they played in them.</Text>
            </Card>
          ) : (
            <ListGroup>
              {shown.map((d, i) => (
                <Unready key={d.key} d={d} last={i === shown.length - 1} />
              ))}
            </ListGroup>
          )}
          {unready.length > SHOWN ? <Button title={all ? 'Show fewer' : `Show all ${unready.length}`} kind="ghost" onPress={() => setAll(!all)} /> : null}
        </>
      ) : null}

      <View style={{ gap: space.sm, marginTop: space.xl }}>
        <CheckingGames />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button title="Update their games" kind="secondary" loading={!!checking} onPress={() => void addOpponent(opponent.name)} />
        <Button title="Remove" kind="ghost" onPress={remove} />
      </View>
    </>
  );
}

function Usual({ side, label, choices }: { side: 'w' | 'b'; label: string; choices: Choice[] }) {
  return (
    <View style={{ gap: space.xs }}>
      <View style={styles.row}>
        <SideDot side={side} />
        <Text style={type.callout}>{label}</Text>
      </View>
      <Text style={type.headline}>{choices.map((c) => `${c.san} ${percent(c.share)}`).join('  ·  ')}</Text>
    </View>
  );
}

/** One of their moves the lines don't cover. Opens the editor on it. */
function Unready({ d, last }: { d: Departure; last: boolean }) {
  const ply = d.sans.length;
  return (
    <ListRow
      title={`${d.opening ? `${d.opening}, ` : ''}${moveLabel(ply, d.sans[ply - 1], true)}`}
      detail={plural(d.games.length, 'game')}
      onPress={() => router.push(`/rep/${SIDE_IDS[d.side]}?at=${encodeURIComponent(d.nodeId)}&play=${d.uci}`)}
      last={last}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.page, paddingTop: space.md, paddingBottom: space.xxl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  error: { ...type.callout, color: colors.bad },
});
