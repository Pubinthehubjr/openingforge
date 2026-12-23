import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Arrow, Board, uciToMove } from '../../components/Board';
import { EnginePanel } from '../../components/EnginePanel';
import { LockableScrollView } from '../../components/ScrollLock';
import { Button, Card, ProgressBar } from '../../components/ui';
import { Chess } from 'chess.js';
import { DrillLine, allLines, dueLines, linesThrough, shuffled, swapIn } from '../../lib/drill';
import { SIDE_IDS, SIDE_NAMES, findGroup, groupView, openingTitle, parseKey, playedAsBoth } from '../../lib/groups';
import { MoveInput, ROOT_ID, isUserMove, moveLabel } from '../../lib/repertoire';
import { extendLine, recordDrillAnswer } from '../../lib/srs';
import { recordTrained } from '../../lib/stats';
import { useRepertoires } from '../../lib/store';
import { colors, space, type } from '../../theme';

type Feedback =
  | { kind: 'idle' }
  | { kind: 'right' }
  | { kind: 'wrong'; tried: string }
  /** A move from another of your lines, when the lines that have it are done. */
  | { kind: 'other'; san: string };

export default function Drill() {
  // `focus` (position ids, comma-separated) drills only those positions, as the Your games screen does.
  // `due` drills only the lines with moves due, as Home does.
  const { id, focus, due } = useLocalSearchParams<{ id: string; focus?: string; due?: string }>();
  const { get, update, repertoires, loaded } = useRepertoires();
  // "w" drills every White line, "w:Italian Game" only that opening's lines.
  const key = parseKey(id ?? '');
  const sideId = key ? SIDE_IDS[key.side] : '';
  const whole = key ? get(sideId) : undefined;
  const rep = useMemo(() => {
    if (!whole || !key) return undefined;
    if (!key.name) return whole;
    const g = findGroup(whole, key.name);
    return g ? groupView(whole, g) : undefined;
  }, [whole, key?.name]);
  const both = useMemo(() => playedAsBoth(repertoires), [repertoires]);
  const title = !key ? '' : key.name ? openingTitle(key.name, key.side, both) : `All ${SIDE_NAMES[key.side]} lines`;
  const { width } = useWindowDimensions();
  const boardSize = Math.min(width, 520);

  // This round's lines in the order they are played, and those that went wrong so far.
  const [lines, setLines] = useState<DrillLine[] | null>(null);
  const [note, setNote] = useState(''); // which lines these are, unless it is all of them
  const [index, setIndex] = useState(0);
  const [wrongLines, setWrongLines] = useState<DrillLine[]>([]);
  const [pos, setPos] = useState(0); // moves played so far along the line
  const [feedback, setFeedback] = useState<Feedback>({ kind: 'idle' });
  // About the current line: whether a wrong move was tried, and whether help was used.
  const [slipped, setSlipped] = useState(false);
  const [helped, setHelped] = useState(false);
  // About the current move: whether it already counts as missed, and the help showing for it.
  const [missedHere, setMissedHere] = useState(false);
  const [help, setHelp] = useState<null | 'hint' | 'answer'>(null);
  const [skippedLast, setSkippedLast] = useState(false);
  const [engineOn, setEngineOn] = useState(false);

  const resetLine = useCallback(() => {
    setPos(0);
    setFeedback({ kind: 'idle' });
    setSlipped(false);
    setHelped(false);
    setMissedHere(false);
    setHelp(null);
    setEngineOn(false);
  }, []);

  /** Starts a round with these lines, in a new random order. */
  const startRound = useCallback(
    (round: DrillLine[], about = '') => {
      setNote(about);
      setLines(shuffled(round));
      setIndex(0);
      setWrongLines([]);
      setSkippedLast(false);
      resetLine();
    },
    [resetLine],
  );

  /** What "all lines" means here: the opening's lines, or those through the positions asked for. */
  const everyLine = useCallback((): DrillLine[] => {
    if (!rep) return [];
    return focus ? linesThrough(rep, focus.split(',')) : allLines(rep);
  }, [rep, focus]);

  const started = useRef(false);
  useEffect(() => {
    if (!loaded || !rep || started.current) return;
    started.current = true;
    const all = everyLine();
    const dueNow = due ? dueLines(rep, shuffled(all)) : [];
    if (dueNow.length > 0) startRound(dueNow, 'Lines with moves due');
    else startRound(all, focus ? 'From your games' : '');
  }, [loaded, rep, due, focus, everyLine, startRound]);

  const line = lines?.[index];
  const path = line?.path ?? [];
  const autoUntil = line?.from ?? 0;
  const currentId = pos === 0 ? ROOT_ID : path[pos - 1];
  const current = rep?.nodes[currentId];
  const nextId = path[pos];
  const finished = !!rep && path.length > 0 && pos >= path.length;
  const userToMove = !!rep && !!nextId && pos >= autoUntil && isUserMove(rep, nextId);
  const last = !!lines && index === lines.length - 1;
  const over = skippedLast || (finished && last);

  // Play the opponent's moves automatically, and everything before the position being drilled.
  useEffect(() => {
    if (!rep || !nextId || userToMove) return;
    const t = setTimeout(() => setPos((p) => p + 1), pos < autoUntil ? 300 : pos === 0 ? 400 : 650);
    return () => clearTimeout(t);
  }, [rep, nextId, userToMove, pos, autoUntil]);

  /** Counts the current move as missed, once: every move you know in this position is due again soon. */
  const miss = useCallback(() => {
    if (!current || missedHere) return;
    setMissedHere(true);
    update(sideId, (r) =>
      current.children.filter((c) => r.nodes[c] && isUserMove(r, c)).reduce((acc, c) => recordDrillAnswer(acc, c, false), r),
    );
  }, [current, missedHere, update, sideId]);

  const giveHelp = (kind: 'hint' | 'answer') => {
    setHelp(kind);
    setHelped(true);
    miss();
  };

  const onMove = useCallback(
    (move: MoveInput) => {
      if (!rep || !lines || !current || !userToMove) return;
      const chess = new Chess(current.fen);
      let uci: string;
      try {
        const m = chess.move({ from: move.from, to: move.to, promotion: move.promotion ?? 'q' });
        uci = m.from + m.to + (m.promotion ?? '');
      } catch {
        return;
      }
      const match = current.children.find((c) => rep.nodes[c].uci === uci && isUserMove(rep, c));
      if (!match) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        setFeedback({ kind: 'wrong', tried: uci });
        setSlipped(true);
        miss();
        return;
      }
      if (match !== nextId) {
        // Another move from your lines. Play a line that has it now, and this one later.
        let next = swapIn(lines, index, pos, match);
        if (!next && focus) {
          next = lines.map((l, i) => (i === index ? { ...l, path: [...path.slice(0, pos), match, ...extendLine(rep, match)] } : l));
        }
        if (!next) {
          setFeedback({ kind: 'other', san: rep.nodes[match].san });
          return;
        }
        setLines(next);
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (!missedHere) update(sideId, (r) => recordDrillAnswer(r, match, true));
      setFeedback({ kind: 'right' });
      setMissedHere(false);
      setHelp(null);
      setPos((p) => p + 1);
    },
    [rep, lines, index, path, current, userToMove, nextId, missedHere, pos, update, sideId, miss, focus],
  );

  useEffect(() => {
    if (!finished || !line) return;
    const leaf = line.path[line.path.length - 1];
    update(sideId, (r) => recordTrained(r, leaf));
    if (slipped || helped) setWrongLines((l) => [...l, line]);
    // Only when a line is finished, not when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const nextLine = () => {
    setIndex((i) => i + 1);
    resetLine();
  };
  /** A skipped line was not solved, so it comes back with the ones that went wrong. */
  const skip = () => {
    if (line) setWrongLines((l) => [...l, line]);
    if (last) setSkippedLast(true);
    else nextLine();
  };

  const lastMove = useMemo(() => (current?.uci ? uciToMove(current.uci) : null), [current]);

  if (!rep) {
    return (
      <View style={styles.screen}>
        <Text style={styles.muted}>This repertoire no longer exists.</Text>
      </View>
    );
  }

  if (!lines) return <View style={styles.screen} />;

  if (lines.length === 0) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        <Stack.Screen options={{ title: `Drill: ${title}` }} />
        <Text style={styles.big}>Nothing to drill yet</Text>
        <Text style={styles.muted}>Add some moves to this repertoire first.</Text>
        <Pressable style={[styles.btn, styles.primary]} onPress={() => router.replace(`/rep/${encodeURIComponent(id ?? '')}`)}>
          <Text style={styles.primaryText}>Edit lines</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const marks: Record<string, string> = {};
  if (feedback.kind === 'wrong') {
    marks[feedback.tried.slice(0, 2)] = colors.wrong;
    marks[feedback.tried.slice(2, 4)] = colors.wrong;
  }
  const arrows: Arrow[] = [];
  if (userToMove && !over && help) {
    const { from, to } = uciToMove(rep.nodes[nextId].uci);
    if (help === 'hint') marks[from] = colors.selected;
    else arrows.push({ from, to, color: colors.good });
  }

  const prompt = finished
    ? helped
      ? 'Solved with hint'
      : 'Solved'
    : skippedLast
      ? 'Line skipped'
      : pos < autoUntil
        ? 'Playing up to where you left your line…'
        : !userToMove
          ? 'Opponent is moving…'
          : feedback.kind === 'wrong'
            ? 'Not in your repertoire. Try again.'
            : feedback.kind === 'other'
              ? `${feedback.san} is in your lines too. This line has another move.`
              : feedback.kind === 'right'
                ? 'Correct! Your move.'
                : 'Your move.';
  const solved = lines.length - wrongLines.length;

  const playedSoFar = path.slice(0, pos).map((nid, i) => moveLabel(i + 1, rep.nodes[nid].san)).join(' ');

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: `Drill: ${title}` }} />
      <LockableScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={styles.status}>
          <View style={styles.statusRow}>
            <Text style={styles.count} accessibilityLabel={`Line ${index + 1} of ${lines.length}`}>
              {index + 1}/{lines.length}
            </Text>
            {note ? <Text style={styles.muted}>{note}</Text> : null}
          </View>
          <ProgressBar value={(index + (finished || skippedLast ? 1 : 0)) / lines.length} />
        </View>
        <View style={{ alignItems: 'center' }}>
          {current ? (
            <Board
              fen={current.fen}
              size={boardSize}
              orientation={rep.side}
              onMove={over || !userToMove ? undefined : onMove}
              lastMove={lastMove}
              marks={marks}
              arrows={arrows}
            />
          ) : null}
        </View>
        <View style={styles.section}>
          <Text
            style={[
              styles.prompt,
              feedback.kind === 'wrong' && !finished && { color: colors.bad },
              finished ? { color: helped ? colors.accent : colors.good } : feedback.kind === 'right' && { color: colors.good },
            ]}
          >
            {prompt}
          </Text>
          {current?.comment && finished ? <Text style={styles.muted}>Note: {current.comment}</Text> : null}
          <Text style={styles.moves}>{playedSoFar || ' '}</Text>
        </View>

        {over ? (
          <Card style={[styles.section, { gap: space.md }]}>
            <Text style={type.title}>Drill complete</Text>
            <Text style={type.callout}>
              {wrongLines.length === 0
                ? `You solved ${lines.length === 1 ? 'the line' : `all ${lines.length} lines`} with no mistakes or hints.`
                : `You solved ${solved} of ${lines.length} ${lines.length === 1 ? 'line' : 'lines'} with no mistakes or hints.`}
            </Text>
            {wrongLines.length > 0 ? (
              <Button title={`Drill lines with mistakes (${wrongLines.length})`} onPress={() => startRound(wrongLines, 'Lines with mistakes')} />
            ) : null}
            <Button
              title="Drill all lines"
              kind={wrongLines.length > 0 ? 'secondary' : 'primary'}
              onPress={() => startRound(everyLine(), focus ? 'From your games' : '')}
            />
          </Card>
        ) : finished ? (
          <Button title="Next line" onPress={nextLine} style={styles.section} />
        ) : userToMove ? (
          <View style={[styles.section, styles.row]}>
            <Button title="Hint" kind="secondary" disabled={help !== null} onPress={() => giveHelp('hint')} style={styles.help} />
            <Button title="Show answer" kind="secondary" disabled={help === 'answer'} onPress={() => giveHelp('answer')} style={styles.help} />
            <Button title="Skip line" kind="secondary" onPress={skip} style={styles.help} />
          </View>
        ) : null}

        {finished ? (
          <View style={styles.section}>
            <EnginePanel fen={current!.fen} enabled={engineOn} onToggle={() => setEngineOn((v) => !v)} />
          </View>
        ) : null}
      </LockableScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  big: { color: colors.text, fontSize: 20, fontWeight: '700' },
  status: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, gap: 6 },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  count: { color: colors.text, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  section: { marginHorizontal: 12, marginTop: 12 },
  prompt: { color: colors.text, fontSize: 18, fontWeight: '700' },
  moves: { color: colors.muted, marginTop: 6, fontSize: 14 },
  muted: { color: colors.muted, fontSize: 14 },
  row: { flexDirection: 'row', gap: 8 },
  help: { flex: 1, paddingHorizontal: 4 },
  btn: { borderRadius: 8, paddingVertical: 12, alignItems: 'center' },
  primary: { backgroundColor: colors.accent, paddingHorizontal: 20 },
  primaryText: { color: '#000', fontWeight: '700' },
});
