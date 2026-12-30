import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Board, uciToMove } from '../components/Board';
import { Badge, Button, Card, ProgressBar, SectionLabel, SideDot } from '../components/ui';
import { useEngine } from '../engine/EngineProvider';
import { SIDE_IDS, SIDE_NAMES } from '../lib/groups';
import { Level, Mistake, countWithin } from '../lib/mistakes';
import { setKept, useMistakeCheck, useMistakes } from '../lib/mistakesService';
import { deleteNode, moveLabel } from '../lib/repertoire';
import { useRepertoires } from '../lib/store';
import { useTimed } from '../lib/trainingService';
import { colors, radius, space, type } from '../theme';

const BOARD = 116;
const LEVEL: Record<Level, string> = { blunder: 'Blunder', mistake: 'Mistake', risky: 'Risky' };

/** Runs Stockfish over the user's own moves and lists the ones that give away too much. */
export default function Mistakes() {
  useTimed('repertoire');
  const { loaded, total, checked, mistakes, kept } = useMistakes();
  const { failed, retry } = useMistakeCheck();
  const engine = useEngine();
  const [showKept, setShowKept] = useState(false);
  if (!loaded) return <View style={styles.screen} />;

  const done = checked === total;
  const problem = engine.status === 'error' || failed;
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Card style={{ gap: space.md }}>
          <Text style={type.title}>
            {total === 0
              ? 'No moves to check yet'
              : mistakes.length > 0
                ? `${mistakes.length} ${mistakes.length === 1 ? 'move' : 'moves'} to look at`
                : done
                  ? 'No mistakes found'
                  : 'Checking your moves'}
          </Text>
          {total > 0 && !done ? <ProgressBar value={checked / total} /> : null}
          <Text style={type.callout}>
            {total === 0
              ? 'Add some lines first, then come back.'
              : problem
                ? 'Stockfish stopped answering. The moves checked so far are kept.'
                : done
                  ? `Stockfish has checked all ${total} of your moves. New moves are checked when you open this page.`
                  : engine.status === 'loading'
                    ? 'Starting Stockfish…'
                    : `Checking move ${checked + 1} of ${total}. It pauses if you leave this page and carries on when you come back.`}
          </Text>
          {problem && engine.status !== 'error' ? <Button title="Try again" kind="secondary" onPress={retry} /> : null}
        </Card>

        {mistakes.length > 0 ? (
          <>
            <SectionLabel>Worst first</SectionLabel>
            <View style={{ gap: space.sm }}>
              {mistakes.map((m) => (
                <MistakeCard key={m.key} m={m} />
              ))}
            </View>
          </>
        ) : null}

        {kept.length > 0 ? (
          <View style={{ marginTop: space.lg, gap: space.sm }}>
            <Button
              title={showKept ? 'Hide moves you kept' : `Show moves you kept (${kept.length})`}
              kind="ghost"
              onPress={() => setShowKept((v) => !v)}
            />
            {showKept ? kept.map((m) => <MistakeCard key={m.key} m={m} kept />) : null}
          </View>
        ) : null}

        <Text style={styles.note}>
          Stockfish judges best play by both sides. Gambits often cost a little on purpose, so a "Risky" move can still be a good choice:
          tap Keep and it won't be flagged again.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function MistakeCard({ m, kept }: { m: Mistake; kept?: boolean }) {
  const { get, update } = useRepertoires();
  const rep = get(SIDE_IDS[m.side]);
  const node = rep?.nodes[m.nodeIds[0]];
  if (!rep || !node?.parentId) return null;
  const parentId = node.parentId;
  const ply = m.sans.length;
  const san = m.sans[ply - 1];
  const better = m.check.line[0] ?? m.check.best;

  const see = () => router.push(`/rep/${rep.id}?at=${encodeURIComponent(parentId)}&play=${m.check.best}`);
  const remove = () => {
    const n = countWithin(rep, m.nodeIds);
    Alert.alert(
      `Remove ${san}?`,
      n === 1 ? 'This move will be removed from your lines.' : `It and the ${n - 1} saved ${n === 2 ? 'move' : 'moves'} after it will be removed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => update(rep.id, (r) => m.nodeIds.reduce((acc, id) => deleteNode(acc, id), r)) },
      ],
    );
  };

  return (
    <Card style={{ gap: space.md }}>
      <View style={styles.row}>
        <View style={styles.board} pointerEvents="none">
          <Board
            fen={m.fen}
            size={BOARD}
            orientation={m.side}
            coordinates={false}
            arrows={[
              { ...uciToMove(m.uci), color: colors.bad },
              { ...uciToMove(m.check.best), color: colors.good },
            ]}
          />
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <View style={styles.head}>
            <SideDot side={m.side} />
            <Text style={[type.caption, { flex: 1 }]}>{SIDE_NAMES[m.side]}</Text>
            <Badge label={LEVEL[m.level]} tone={m.level === 'risky' ? 'accent' : 'bad'} />
          </View>
          <Text style={type.body}>
            You play <Text style={{ color: colors.bad, fontWeight: '700' }}>{moveLabel(ply, san, true)}</Text>
          </Text>
          <Text style={type.body}>
            Better: <Text style={{ color: colors.good, fontWeight: '700' }}>{better}</Text>
          </Text>
          <Text style={type.callout}>
            Winning chances: {Math.round(m.check.after)}% instead of {Math.round(m.check.before)}%
          </Text>
        </View>
      </View>
      <Text style={styles.line}>{m.sans.map((s, i) => moveLabel(i + 1, s, i === 0)).join(' ')}</Text>
      <View style={styles.actions}>
        <Button title={`Try ${better}`} kind="secondary" onPress={see} style={styles.small} />
        <Button title="Remove" kind="secondary" onPress={remove} style={styles.small} />
        <Button title={kept ? 'Flag again' : 'Keep'} kind="secondary" onPress={() => setKept(m.key, !kept)} style={styles.small} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.page, paddingBottom: space.xxl },
  row: { flexDirection: 'row', gap: space.md },
  board: { width: BOARD, height: BOARD, borderRadius: radius.sm, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  line: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: space.sm },
  small: { flex: 1, minHeight: 40, paddingHorizontal: space.xs },
  note: { color: colors.faint, fontSize: 13, lineHeight: 18, marginTop: space.xl, marginHorizontal: space.xs },
});
