import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Arrow, Board, uciToMove } from '../../components/Board';
import { EnginePanel } from '../../components/EnginePanel';
import { LockableScrollView } from '../../components/ScrollLock';
import { Chess } from 'chess.js';
import { SIDE_IDS, SIDE_NAMES, findGroup, groupView, parseKey } from '../../lib/groups';
import { MoveInput, ROOT_ID, isUserMove, moveLabel, pathTo } from '../../lib/repertoire';
import { dueCount, extendLine, nextDueLabel, pickDrillLine, recordDrillAnswer } from '../../lib/srs';
import { recordTrained } from '../../lib/stats';
import { useRepertoires } from '../../lib/store';
import { colors } from '../../theme';

type Feedback = { kind: 'idle' } | { kind: 'right' } | { kind: 'wrong'; tried: string };

export default function Drill() {
  // `focus` (position ids, comma-separated) drills those positions first, as the Your games screen does.
  const { id, focus } = useLocalSearchParams<{ id: string; focus?: string }>();
  const queue = useRef(focus ? focus.split(',') : []);
  const { get, update: updateSide } = useRepertoires();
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
  // Answers are recorded on the whole side, where the cards live.
  const update = useCallback(
    (_id: string, fn: Parameters<typeof updateSide>[1]) => updateSide(sideId, fn),
    [updateSide, sideId],
  );
  const title = key ? key.name ?? `All ${SIDE_NAMES[key.side]} lines` : '';
  const { width } = useWindowDimensions();
  const boardSize = Math.min(width, 520);

  const [line, setLine] = useState<string[]>([]);
  const [pos, setPos] = useState(0); // moves played so far along `line`
  const [feedback, setFeedback] = useState<Feedback>({ kind: 'idle' });
  const [missed, setMissed] = useState<Set<string>>(new Set());
  const [showAnswer, setShowAnswer] = useState(false);
  const [practice, setPractice] = useState(false);
  const [engineOn, setEngineOn] = useState(false);
  // Moves before this one are played for you, to reach the position being drilled.
  const [autoUntil, setAutoUntil] = useState(0);
  const [focused, setFocused] = useState(false);
  const [stats, setStats] = useState({ right: 0, wrong: 0, lines: 0 });
  const started = useRef(false);

  const startLine = useCallback(
    (forcePractice?: boolean) => {
      if (!rep) return;
      let target = queue.current.shift();
      while (target && !rep.nodes[target]?.children.length) target = queue.current.shift();
      setFocused(!!target);
      if (target) {
        const before = pathTo(rep, target).map((n) => n.id);
        setPractice(false);
        setAutoUntil(before.length);
        setLine([...before, ...extendLine(rep, target)]);
      } else {
        const due = dueCount(rep) > 0;
        const usePractice = forcePractice ?? !due;
        setPractice(usePractice);
        setAutoUntil(0);
        setLine(pickDrillLine(rep, Date.now(), Math.random, !usePractice));
      }
      setPos(0);
      setFeedback({ kind: 'idle' });
      setMissed(new Set());
      setShowAnswer(false);
      setEngineOn(false);
    },
    [rep],
  );

  useEffect(() => {
    if (rep && !started.current) {
      started.current = true;
      startLine();
    }
  }, [rep, startLine]);

  const currentId = pos === 0 ? ROOT_ID : line[pos - 1];
  const current = rep?.nodes[currentId];
  const nextId = line[pos];
  const finished = !!rep && line.length > 0 && pos >= line.length;
  const userToMove = !!rep && !!nextId && pos >= autoUntil && isUserMove(rep, nextId);

  // Play the opponent's moves automatically, and everything before the position being drilled.
  useEffect(() => {
    if (!rep || !nextId || userToMove) return;
    const t = setTimeout(() => setPos((p) => p + 1), pos < autoUntil ? 300 : pos === 0 ? 400 : 650);
    return () => clearTimeout(t);
  }, [rep, nextId, userToMove, pos, autoUntil]);

  const onMove = useCallback(
    (move: MoveInput) => {
      if (!rep || !current || !userToMove) return;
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
        if (!missed.has(nextId)) {
          setMissed((s) => new Set(s).add(nextId));
          setStats((s) => ({ ...s, wrong: s.wrong + 1 }));
          // A miss counts against every move you know in this position.
          const alternatives = current.children.filter((c) => isUserMove(rep, c));
          update(rep.id, (r) => alternatives.reduce((acc, c) => recordDrillAnswer(acc, c, false), r));
        }
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const wasMissed = missed.has(nextId);
      if (!wasMissed) {
        setStats((s) => ({ ...s, right: s.right + 1 }));
        update(rep.id, (r) => recordDrillAnswer(r, match, true));
      }
      setFeedback({ kind: 'right' });
      setShowAnswer(false);
      if (match !== nextId) {
        // You played another move from your repertoire: follow that line instead.
        setLine((l) => [...l.slice(0, pos), match, ...extendLine(rep, match)]);
      }
      setPos((p) => p + 1);
    },
    [rep, current, userToMove, nextId, missed, pos, update],
  );

  useEffect(() => {
    if (!finished) return;
    setStats((s) => ({ ...s, lines: s.lines + 1 }));
    const leaf = line[line.length - 1];
    updateSide(sideId, (r) => recordTrained(r, leaf));
    // Only when a line is finished, not when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const lastMove = useMemo(() => (current?.uci ? uciToMove(current.uci) : null), [current]);

  if (!rep) {
    return (
      <View style={styles.screen}>
        <Text style={styles.muted}>This repertoire no longer exists.</Text>
      </View>
    );
  }

  if (line.length === 0) {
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
  if (showAnswer && current && userToMove) {
    for (const c of current.children) {
      if (isUserMove(rep, c)) arrows.push({ ...uciToMove(rep.nodes[c].uci), color: colors.good });
    }
  }

  const due = dueCount(rep);
  const prompt = finished
    ? missed.size === 0
      ? 'Line complete, no mistakes.'
      : `Line complete. You missed ${missed.size === 1 ? '1 move, which' : `${missed.size} moves, which`} will come back in 10 minutes.`
    : pos < autoUntil
      ? 'Playing up to where you left your line…'
      : !userToMove
        ? 'Opponent is moving…'
        : feedback.kind === 'wrong'
          ? 'Not in your repertoire. Try again.'
          : feedback.kind === 'right'
            ? 'Correct! Your move.'
            : 'Your move.';

  const playedSoFar = line.slice(0, pos).map((nid, i) => moveLabel(i + 1, rep.nodes[nid].san)).join(' ');

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: `Drill: ${title}` }} />
      <LockableScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={styles.statusRow}>
          <Text style={styles.muted}>{focused ? 'From your games' : practice ? 'Practice (nothing due)' : `${due} due`}</Text>
          <Text style={styles.muted}>
            ✓ {stats.right} ✗ {stats.wrong} · {stats.lines} {stats.lines === 1 ? 'line' : 'lines'}
          </Text>
        </View>
        <View style={{ alignItems: 'center' }}>
          {current ? (
            <Board
              fen={current.fen}
              size={boardSize}
              orientation={rep.side}
              onMove={finished || !userToMove ? undefined : onMove}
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
              (finished || feedback.kind === 'right') && { color: colors.good },
            ]}
          >
            {prompt}
          </Text>
          {current?.comment && finished ? <Text style={styles.muted}>Note: {current.comment}</Text> : null}
          <Text style={styles.moves}>{playedSoFar || ' '}</Text>
        </View>

        {!finished && userToMove ? (
          <View style={[styles.section, styles.row]}>
            <Pressable style={styles.btn} onPress={() => setShowAnswer(true)}>
              <Text style={styles.btnText}>Show answer</Text>
            </Pressable>
            <Pressable style={styles.btn} onPress={() => startLine()}>
              <Text style={styles.btnText}>Skip line</Text>
            </Pressable>
          </View>
        ) : null}

        {finished ? (
          <>
            <View style={[styles.section, styles.row]}>
              <Pressable style={[styles.btn, styles.primary]} onPress={() => startLine()}>
                <Text style={styles.primaryText}>{dueCount(rep) > 0 ? 'Next line' : 'Practice another'}</Text>
              </Pressable>
              <Pressable style={styles.btn} onPress={() => router.back()}>
                <Text style={styles.btnText}>Done</Text>
              </Pressable>
            </View>
            {dueCount(rep) === 0 ? (
              <Text style={[styles.section, styles.muted]}>All caught up. {nextDueLabel(rep)}.</Text>
            ) : null}
            <View style={styles.section}>
              <EnginePanel fen={current!.fen} enabled={engineOn} onToggle={() => setEngineOn((v) => !v)} />
            </View>
          </>
        ) : null}
      </LockableScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  big: { color: colors.text, fontSize: 20, fontWeight: '700' },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 8 },
  section: { marginHorizontal: 12, marginTop: 12 },
  prompt: { color: colors.text, fontSize: 18, fontWeight: '700' },
  moves: { color: colors.muted, marginTop: 6, fontSize: 14 },
  muted: { color: colors.muted, fontSize: 14 },
  row: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, backgroundColor: colors.card, borderRadius: 8, paddingVertical: 12, alignItems: 'center' },
  btnText: { color: colors.text, fontWeight: '600' },
  primary: { backgroundColor: colors.accent, paddingHorizontal: 20 },
  primaryText: { color: '#000', fontWeight: '700' },
});
