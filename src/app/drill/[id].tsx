import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Arrow, Board, uciToMove } from '../../components/Board';
import { LockableScrollView } from '../../components/ScrollLock';
import { Button, Card, ProgressBar, icons } from '../../components/ui';
import { Chess } from 'chess.js';
import { analysePath } from '../../lib/analysis';
import { DrillLine, allLines, dueLines, linesEnding, linesThrough, shuffled, swapIn } from '../../lib/drill';
import { SIDE_IDS, SIDE_NAMES, findGroup, groupKey, groupView, lineGroupName, openingTitle, parseKey, playedAsBoth } from '../../lib/groups';
import { ALL } from '../../lib/race';
import { MoveInput, ROOT_ID, isUserMove, moveLabel } from '../../lib/repertoire';
import { PlanTask, taskLines } from '../../lib/plan';
import { recordPractice } from '../../lib/practiceService';
import { playSound } from '../../lib/sounds';
import { extendLine, recordDrillAnswer } from '../../lib/srs';
import { troubleLines } from '../../lib/trouble';
import { recordTrained } from '../../lib/stats';
import { useRepertoires } from '../../lib/store';
import { currentPlan, useTimed } from '../../lib/trainingService';
import { colors, space, type } from '../../theme';

type Feedback =
  | { kind: 'idle' }
  | { kind: 'right' }
  | { kind: 'wrong'; tried: string }
  /** A move from another of your lines, when the lines that have it are done. */
  | { kind: 'other'; san: string };

export default function Drill() {
  // `focus` (position ids, comma-separated) drills only those positions, as the Your games screen does.
  // `lines` (ids of their last moves) drills only those lines, as choosing a variation does.
  // `task` drills what is left of that task in today's plan.
  const { id, focus, lines: only, task: taskKind } = useLocalSearchParams<{ id: string; focus?: string; lines?: string; task?: PlanTask['kind'] }>();
  useTimed('drill');
  const { get, update, repertoires, loaded } = useRepertoires();
  // "w" drills every White line, "w:Italian Game" only that opening's lines, and "due" the lines due, of
  // either colour, as Home does. ALL drills everything.
  const dueOnly = id === 'due';
  const planned = id === 'plan';
  const trouble = id === 'trouble' || (planned && taskKind === 'trouble'); // only the moves that keep going wrong
  const everything = id === ALL;
  const key = parseKey(id ?? '');
  const both = useMemo(() => playedAsBoth(repertoires), [repertoires]);
  const title = planned ? "today's plan" : trouble ? 'trouble spots' : dueOnly ? 'lines due' : everything ? 'All openings' : !key ? '' : key.name ? openingTitle(key.name, key.side, both) : `All ${SIDE_NAMES[key.side]} lines`;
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

  const resetLine = useCallback((next?: DrillLine) => {
    setPos(next?.start ?? 0);
    setFeedback({ kind: 'idle' });
    setSlipped(false);
    setHelped(false);
    setMissedHere(false);
    setHelp(null);
  }, []);

  /** Starts a round with these lines, in a new random order. */
  const startRound = useCallback(
    (round: DrillLine[], about = '') => {
      setNote(about);
      const order = shuffled(round);
      setLines(order);
      setIndex(0);
      setWrongLines([]);
      setSkippedLast(false);
      resetLine(order[0]);
    },
    [resetLine],
  );

  // What "all lines" means at the end: the lines this drill began with.
  const [everyLine, setEveryLine] = useState<DrillLine[]>([]);
  const fromGames = !!focus || (planned && taskKind === 'missed');
  const about = fromGames ? 'From your games' : '';
  const started = useRef(false);
  useEffect(() => {
    if (!loaded || started.current) return;
    started.current = true;
    let all: DrillLine[] = [];
    if (planned) {
      const task = currentPlan()?.tasks.find((t) => t.kind === taskKind);
      if (task) all = taskLines(task, (['w', 'b'] as const).map((s) => get(SIDE_IDS[s])!));
    } else if (trouble) all = troubleLines((['w', 'b'] as const).map((s) => get(SIDE_IDS[s])!));
    else if (dueOnly) all = (['w', 'b'] as const).flatMap((s) => dueLines(get(SIDE_IDS[s])!));
    else if (everything) all = (['w', 'b'] as const).flatMap((s) => allLines(get(SIDE_IDS[s])!));
    else if (key) {
      const whole = get(SIDE_IDS[key.side])!;
      const group = key.name ? findGroup(whole, key.name) : undefined;
      const view = group ? groupView(whole, group) : key.name ? undefined : whole;
      if (view) all = focus ? linesThrough(view, focus.split(',')) : only ? linesEnding(view, only.split(',')) : allLines(view);
    }
    setEveryLine(all);
    startRound(all, about);
  }, [loaded, planned, taskKind, dueOnly, everything, trouble, key, focus, only, about, get, startRound]);

  const line = lines?.[index];
  const sideId = SIDE_IDS[line?.side ?? 'w'];
  const rep = get(sideId);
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

  /** Counts the current move as missed, once: every move this drill has in the position is due again soon. */
  const miss = useCallback(() => {
    if (!current || !lines || missedHere) return;
    setMissedHere(true);
    const here = current.children.filter((c) => lines.some((l) => l.path[pos] === c));
    update(sideId, (r) => here.filter((c) => r.nodes[c]).reduce((acc, c) => recordDrillAnswer(acc, c, false), r));
  }, [current, lines, pos, missedHere, update, sideId]);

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
        void playSound('wrong');
        setFeedback({ kind: 'wrong', tried: uci });
        setSlipped(true);
        miss();
        return;
      }
      if (match !== nextId) {
        // Another move from your lines. Play a line that has it now, and this one later.
        let next = swapIn(lines, index, pos, match);
        if (!next && fromGames) {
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
    [rep, lines, index, path, current, userToMove, nextId, missedHere, pos, update, sideId, miss, fromGames],
  );

  useEffect(() => {
    if (!finished || !line) return;
    const leaf = line.path[line.path.length - 1];
    update(sideId, (r) => recordTrained(r, leaf));
    recordPractice();
    void playSound('done');
    if (slipped || helped) setWrongLines((l) => [...l, line]);
    // Only when a line is finished, not when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const nextLine = () => {
    setIndex((i) => i + 1);
    resetLine(lines?.[index + 1]);
  };
  /** A skipped line was not solved, so it comes back with the ones that went wrong. */
  const skip = () => {
    if (line) setWrongLines((l) => [...l, line]);
    if (last) setSkippedLast(true);
    else nextLine();
  };

  const lastMove = useMemo(() => (current?.uci ? uciToMove(current.uci) : null), [current]);

  if (!lines || !rep) return <View style={styles.screen} />;

  if (lines.length === 0) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        <Stack.Screen options={{ title: `Drill: ${title}` }} />
        <Text style={styles.big}>Nothing to drill</Text>
        <Button title="Go back" kind="secondary" onPress={() => router.back()} />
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
    if (help === 'hint') marks[from] = colors.right;
    else arrows.push({ from, to, color: colors.good });
  }

  const prompt = finished
    ? helped
      ? 'Solved with hint'
      : 'Solved'
    : skippedLast
      ? trouble ? 'Move skipped' : 'Line skipped'
      : pos < autoUntil
        ? trouble
          ? 'Playing up to your move…'
          : 'Playing up to where you left your line…'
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
  // Trouble spots are single moves rather than lines.
  const [one, many] = trouble ? ['move', 'moves'] : ['line', 'lines'];
  // The opening to add to: this drill's, or none if its lines are from several.
  const openings = over
    ? [...new Set(everyLine.map((l) => groupKey(l.side, lineGroupName(get(SIDE_IDS[l.side])!, l.path[l.path.length - 1]))))]
    : [];
  const opening = openings.length === 1 ? parseKey(openings[0]) : null;

  const analyse = (
    <Button
      title="Analyse"
      icon={icons.analyse}
      kind="secondary"
      onPress={() => router.push(analysePath(path.map((nid) => rep.nodes[nid].uci), pos, rep.side))}
      style={styles.section}
    />
  );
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

        {over && finished ? analyse : null}
        {over ? (
          <Card style={[styles.section, { gap: space.md }]}>
            <Text style={type.title}>Drill complete</Text>
            <Text style={type.callout}>
              {wrongLines.length === 0
                ? `You solved ${lines.length === 1 ? `the ${one}` : `all ${lines.length} ${many}`} with no mistakes or hints.`
                : `You solved ${solved} of ${lines.length} ${lines.length === 1 ? one : many} with no mistakes or hints.`}
            </Text>
            <Button title={planned ? "Back to today's plan" : 'Done'} onPress={() => router.back()} />
            {wrongLines.length > 0 ? (
              <Button
                title={`Drill ${many} with mistakes (${wrongLines.length})`}
                kind="secondary"
                onPress={() => startRound(wrongLines, trouble ? 'Moves with mistakes' : 'Lines with mistakes')}
              />
            ) : (
              <Button
                title={trouble ? 'Drill them again' : only ? (everyLine.length === 1 ? 'Drill it again' : 'Drill these again') : 'Drill all again'}
                kind="secondary"
                onPress={() => startRound(everyLine, about)}
              />
            )}
            {opening ? <Button title="Open in Repertoires" kind="ghost" onPress={() => router.replace(`/rep/${encodeURIComponent(openings[0])}`)} /> : null}
          </Card>
        ) : finished ? (
          <>
            <Button title={`Next ${one}`} onPress={nextLine} style={styles.section} />
            {analyse}
          </>
        ) : userToMove ? (
          <View style={[styles.section, styles.row]}>
            <Button title="Hint" kind="secondary" disabled={help !== null} onPress={() => giveHelp('hint')} style={styles.help} />
            <Button title="Show answer" kind="secondary" disabled={help === 'answer'} onPress={() => giveHelp('answer')} style={styles.help} />
            <Button title={`Skip ${one}`} kind="secondary" onPress={skip} style={styles.help} />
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
});
