import { Chess } from 'chess.js';
import * as Haptics from 'expo-haptics';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Arrow, Board, uciToMove } from '../../components/Board';
import { LockableScrollView } from '../../components/ScrollLock';
import { Button, Card, ProgressBar, icons } from '../../components/ui';
import { DrillLine, allLines } from '../../lib/drill';
import { SIDE_IDS, findGroup, groupView, openingTitle, parseKey, playedAsBoth } from '../../lib/groups';
import { recordPractice } from '../../lib/practiceService';
import { ALL, PENALTY_MS, RACE_MS, REPLY_MS, raceLines } from '../../lib/race';
import { MoveInput, ROOT_ID, Repertoire, isUserMove, moveLabel } from '../../lib/repertoire';
import { playSound } from '../../lib/sounds';
import { useRepertoires } from '../../lib/store';
import { recordRace, useTimed, useTraining } from '../../lib/trainingService';
import { colors, space, type } from '../../theme';

/** How long the right move is shown after a wrong one. */
const SHOW_MS = 900;

interface Miss {
  side: 'w' | 'b';
  /** The position it was missed in. */
  at: string;
  label: string;
}

/** Sixty seconds to play as many right moves as possible, from one opening or all of them. Reviews are not affected. */
export default function Race() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useTimed('drill');
  const { get, repertoires, loaded } = useRepertoires();
  const best = useTraining()?.races[id ?? ''] ?? 0;
  const key = parseKey(id ?? '');
  const both = useMemo(() => playedAsBoth(repertoires), [repertoires]);
  const title = id === ALL ? 'All openings' : key?.name ? openingTitle(key.name, key.side, both) : 'Race';
  const [race, setRace] = useState(0);
  const [result, setResult] = useState<{ moves: number; lines: number; misses: Miss[]; before: number } | null>(null);

  // The lines as they are when the page opens: nothing here changes them.
  const lines = useMemo((): DrillLine[] => {
    if (!loaded) return [];
    if (id === ALL) return (['w', 'b'] as const).flatMap((s) => allLines(get(SIDE_IDS[s])!));
    const rep = key ? get(SIDE_IDS[key.side]) : undefined;
    const group = rep && key?.name ? findGroup(rep, key.name) : undefined;
    return rep && group ? allLines(groupView(rep, group)) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, id]);

  const start = () => {
    setResult(null);
    setRace((n) => n + 1);
  };
  const finish = useCallback(
    (moves: number, done: number, misses: Miss[]) => {
      setResult({ moves, lines: done, misses, before: best });
      recordRace(id!, moves);
    },
    [best, id],
  );

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: `Race: ${title}` }} />
      {result ? (
        <Result result={result} sideOf={(m) => SIDE_IDS[m.side]} onAgain={start} />
      ) : race > 0 && lines.length > 0 ? (
        <Run key={race} lines={lines} reps={repertoires} onFinish={finish} />
      ) : (
        <View style={styles.center}>
          <Card style={styles.card}>
            <Text style={type.title}>60-second race</Text>
            <Text style={type.callout}>
              {lines.length > 0
                ? `Play as many right moves as you can. A wrong one costs ${PENALTY_MS / 1000} seconds.`
                : 'Add some lines first, then race through them.'}
            </Text>
            {best > 0 ? <Text style={type.headline}>Your best: {best}</Text> : null}
            <Button title="Start" icon={icons.play} disabled={lines.length === 0} onPress={start} />
          </Card>
        </View>
      )}
    </SafeAreaView>
  );
}

function Run({ lines, reps, onFinish }: { lines: DrillLine[]; reps: Repertoire[]; onFinish: (moves: number, lines: number, misses: Miss[]) => void }) {
  const { width } = useWindowDimensions();
  const [queue, setQueue] = useState(() => raceLines(reps, lines));
  const [index, setIndex] = useState(0);
  const [pos, setPos] = useState(() => queue[0].start ?? 0);
  const [wrong, setWrong] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const end = useRef(Date.now() + RACE_MS);
  const [left, setLeft] = useState(RACE_MS);
  const tally = useRef({ moves: 0, lines: 0, misses: [] as Miss[] });
  const over = useRef(false);

  const line = queue[index];
  const rep = reps.find((r) => r.side === line.side)!;
  const at = pos === 0 ? ROOT_ID : line.path[pos - 1];
  const node = rep.nodes[at];
  const nextId = line.path[pos];
  const mine = !!nextId && isUserMove(rep, nextId);

  useEffect(() => {
    const t = setInterval(() => {
      const ms = Math.max(0, end.current - Date.now());
      setLeft(ms);
      if (ms > 0 || over.current) return;
      over.current = true;
      void playSound('done');
      onFinish(tally.current.moves, tally.current.lines, tally.current.misses);
    }, 100);
    return () => clearInterval(t);
  }, [onFinish]);

  const next = useCallback(() => {
    setWrong(null);
    const more = index + 1 < queue.length ? queue : [...queue, ...raceLines(reps, lines)];
    if (more !== queue) setQueue(more);
    setIndex(index + 1);
    setPos(more[index + 1].start ?? 0);
  }, [index, queue, reps, lines]);

  // The opponent's moves, and on to the next line at the end of one.
  useEffect(() => {
    if (wrong || mine) return;
    const t = setTimeout(() => {
      if (nextId) return setPos((p) => p + 1);
      tally.current.lines++;
      recordPractice();
      next();
    }, REPLY_MS);
    return () => clearTimeout(t);
  }, [wrong, mine, nextId, next]);

  useEffect(() => {
    if (!wrong) return;
    const t = setTimeout(next, SHOW_MS);
    return () => clearTimeout(t);
    // Once for each wrong move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wrong]);

  const onMove = (move: MoveInput) => {
    if (!mine || wrong || over.current) return;
    let uci: string;
    try {
      const m = new Chess(node.fen).move({ from: move.from, to: move.to, promotion: move.promotion ?? 'q' });
      uci = m.from + m.to + (m.promotion ?? '');
    } catch {
      return;
    }
    const played = node.children.find((c) => rep.nodes[c].uci === uci);
    if (!played) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      void playSound('wrong');
      end.current -= PENALTY_MS;
      tally.current.misses.push({ side: line.side, at, label: moveLabel(pos + 1, rep.nodes[nextId].san, true) });
      setWrong(uci);
      return;
    }
    tally.current.moves++;
    setScore(tally.current.moves);
    if (played === nextId) return setPos((p) => p + 1);
    // Another of the user's own moves here is right too, but this line goes on with a different one.
    next();
  };

  const arrows: Arrow[] = wrong && nextId ? [{ ...uciToMove(rep.nodes[nextId].uci), color: colors.good }] : [];
  const marks: Record<string, string> = wrong ? { [wrong.slice(0, 2)]: colors.wrong, [wrong.slice(2, 4)]: colors.wrong } : {};
  return (
    <LockableScrollView contentContainerStyle={{ paddingBottom: space.xl }}>
      <View style={styles.status}>
        <View style={styles.row}>
          <Text style={[styles.big, left < 10_000 && { color: colors.bad }]} accessibilityLabel={`${Math.ceil(left / 1000)} seconds left`}>
            {Math.ceil(left / 1000)}
          </Text>
          <Text style={styles.big} accessibilityLabel={`${score} right`}>
            {score}
          </Text>
        </View>
        <ProgressBar value={left / RACE_MS} color={left < 10_000 ? colors.bad : colors.accent} />
      </View>
      <View style={{ alignItems: 'center' }}>
        <Board
          fen={node.fen}
          size={Math.min(width, 520)}
          orientation={rep.side}
          onMove={mine && !wrong ? onMove : undefined}
          lastMove={node.uci ? uciToMove(node.uci) : null}
          marks={marks}
          arrows={arrows}
        />
      </View>
      <Text style={[styles.prompt, wrong && { color: colors.bad }]}>{wrong ? `It was ${rep.nodes[nextId].san}` : mine ? 'Your move' : ' '}</Text>
    </LockableScrollView>
  );
}

function Result({ result, sideOf, onAgain }: { result: { moves: number; lines: number; misses: Miss[]; before: number }; sideOf: (m: Miss) => string; onAgain: () => void }) {
  const { moves, lines, misses, before } = result;
  const record = moves > before && before > 0;
  // One drill has one colour, so the colour with the most misses goes first.
  const sides = (['w', 'b'] as const).map((s) => misses.filter((m) => m.side === s)).sort((a, b) => b.length - a.length);
  const drill = sides[0];
  const different = [...new Map(misses.map((m) => [m.side + m.at, m])).values()];
  return (
    <View style={styles.center}>
      <Card style={styles.card}>
        <Text style={type.caption}>{record ? 'New best' : 'Time is up'}</Text>
        <Text style={type.number}>{moves}</Text>
        <Text style={type.callout}>
          right {moves === 1 ? 'move' : 'moves'}, {lines} {lines === 1 ? 'line' : 'lines'} finished
          {before > 0 && !record ? ` · your best is ${Math.max(before, moves)}` : ''}
        </Text>
        {different.length > 0 ? (
          <Text style={type.callout}>
            Missed: {different.slice(0, 6).map((m) => m.label).join(', ')}
            {different.length > 6 ? ` and ${different.length - 6} more` : ''}
          </Text>
        ) : null}
        <Button title="Race again" icon={icons.race} onPress={onAgain} />
        {drill.length > 0 ? (
          <Button
            title="Drill what you missed"
            kind="secondary"
            onPress={() => router.push(`/drill/${sideOf(drill[0])}?focus=${encodeURIComponent([...new Set(drill.map((m) => m.at))].join(','))}`)}
          />
        ) : null}
        <Button title="Done" kind="ghost" onPress={() => router.back()} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, justifyContent: 'center', padding: space.xl },
  card: { gap: space.md, padding: space.xl },
  status: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  big: { color: colors.text, fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] },
  prompt: { color: colors.text, fontSize: 18, fontWeight: '700', margin: 12 },
});
