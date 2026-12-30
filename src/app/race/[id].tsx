import { Chess } from 'chess.js';
import * as Haptics from 'expo-haptics';
import { Stack, router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Arrow, Board, uciToMove } from '../../components/Board';
import { LockableScrollView } from '../../components/ScrollLock';
import { Button, Card, Icon, ProgressBar, icons } from '../../components/ui';
import { analysePath } from '../../lib/analysis';
import { SIDE_IDS, SIDE_NAMES, findGroup, openingTitle, parseKey, playedAsBoth } from '../../lib/groups';
import { recordPractice } from '../../lib/practiceService';
import { ALL, RACE_MS, RaceAnswer, RacePosition, raceKey, raceOrder, racePositions } from '../../lib/race';
import { MoveInput, moveLabel } from '../../lib/repertoire';
import { playSound } from '../../lib/sounds';
import { useRepertoires } from '../../lib/store';
import { recordRace, useTimed, useTraining } from '../../lib/trainingService';
import { colors, radius, space, type } from '../../theme';

/** How long a move stays on the board before the next position, in ms. */
const RIGHT_MS = 220;
const WRONG_MS = 450;

/** Plays a move, or gives null if it isn't legal. */
function playOn(fen: string, move: MoveInput): { uci: string; san: string; fen: string } | null {
  const chess = new Chess(fen);
  try {
    const m = chess.move({ from: move.from, to: move.to, promotion: move.promotion ?? 'q' });
    return { uci: m.from + m.to + (m.promotion ?? ''), san: m.san, fen: chess.fen() };
  } catch {
    return null;
  }
}

const lastOf = (p: RacePosition) => (p.path.length ? uciToMove(p.path[p.path.length - 1].uci) : null);
const redOn = (uci: string) => ({ [uci.slice(0, 2)]: colors.wrong, [uci.slice(2, 4)]: colors.wrong });

/** Sixty seconds of positions from one opening or all of them, then a look back at each. Reviews are not affected. */
export default function Race() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useTimed('drill');
  const { get, repertoires, loaded } = useRepertoires();
  const best = useTraining()?.races[raceKey(id ?? '')] ?? 0;
  const key = parseKey(id ?? '');
  const both = useMemo(() => playedAsBoth(repertoires), [repertoires]);
  const title = id === ALL ? 'All openings' : key?.name ? openingTitle(key.name, key.side, both) : 'Race';
  const [race, setRace] = useState(0);
  const [result, setResult] = useState<{ answers: RaceAnswer[]; before: number } | null>(null);
  /** The answer being looked back at. */
  const [open, setOpen] = useState<number | null>(null);
  // Going back from a position returns to the results.
  usePreventRemove(open !== null, () => setOpen(null));

  // The lines as they are when the page opens: nothing here changes them.
  const positions = useMemo((): RacePosition[] => {
    if (!loaded) return [];
    if (id === ALL) return (['w', 'b'] as const).flatMap((s) => racePositions(get(SIDE_IDS[s])!));
    const rep = key ? get(SIDE_IDS[key.side]) : undefined;
    const group = rep && key?.name ? findGroup(rep, key.name) : undefined;
    return rep && group ? racePositions(rep, group.nodes) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, id]);

  const start = () => {
    setResult(null);
    setRace((n) => n + 1);
  };
  const finish = useCallback(
    (answers: RaceAnswer[]) => {
      const right = answers.filter((a) => a.right).length;
      setResult({ answers, before: best });
      recordRace(raceKey(id!), right);
      if (right > 0) recordPractice();
    },
    [best, id],
  );

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: `Race: ${title}` }} />
      {result && open !== null ? (
        <LookBack key={open} answers={result.answers} index={open} onOpen={setOpen} onClose={() => setOpen(null)} />
      ) : result ? (
        <Result {...result} onOpen={setOpen} onAgain={start} />
      ) : race > 0 && positions.length > 0 ? (
        <Run key={race} positions={positions} onFinish={finish} />
      ) : (
        <View style={styles.center}>
          <Card style={styles.card}>
            <Text style={type.title}>60-second race</Text>
            <Text style={type.callout}>
              {positions.length > 0 ? 'Play your move in as many positions as you can.' : 'Add some lines first, then race through them.'}
            </Text>
            {best > 0 ? <Text style={type.headline}>Your best: {best}</Text> : null}
            <Button title="Start" icon={icons.play} disabled={positions.length === 0} onPress={start} />
          </Card>
        </View>
      )}
    </SafeAreaView>
  );
}

function Run({ positions, onFinish }: { positions: RacePosition[]; onFinish: (answers: RaceAnswer[]) => void }) {
  const { width } = useWindowDimensions();
  const [queue, setQueue] = useState(() => raceOrder(positions));
  const [index, setIndex] = useState(0);
  const [played, setPlayed] = useState<{ uci: string; fen: string; right: boolean } | null>(null);
  const [answers, setAnswers] = useState<RaceAnswer[]>([]);
  const given = useRef<RaceAnswer[]>([]);
  const end = useRef(Date.now() + RACE_MS);
  const [left, setLeft] = useState(RACE_MS);
  const over = useRef(false);
  const position = queue[index];

  useEffect(() => {
    const t = setInterval(() => {
      const ms = Math.max(0, end.current - Date.now());
      setLeft(ms);
      if (ms > 0 || over.current) return;
      over.current = true;
      void playSound('done');
      onFinish(given.current);
    }, 100);
    return () => clearInterval(t);
  }, [onFinish]);

  useEffect(() => {
    if (!played) return;
    const t = setTimeout(() => {
      setPlayed(null);
      if (index + 1 === queue.length) setQueue([...queue, ...raceOrder(positions, position)]);
      setIndex(index + 1);
    }, played.right ? RIGHT_MS : WRONG_MS);
    return () => clearTimeout(t);
    // Once for each move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [played]);

  const onMove = (move: MoveInput) => {
    if (played || over.current) return;
    const m = playOn(position.fen, move);
    if (!m) return;
    const right = position.answers.some((a) => a.uci === m.uci);
    void Haptics.notificationAsync(right ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    if (!right) void playSound('wrong');
    given.current = [...given.current, { position, san: m.san, right }];
    setAnswers(given.current);
    setPlayed({ uci: m.uci, fen: m.fen, right });
  };

  const right = answers.filter((a) => a.right).length;
  const hurry = left < 10_000;
  return (
    <>
      <LockableScrollView contentContainerStyle={{ paddingBottom: space.md }}>
        <View style={styles.status}>
          <View style={styles.row}>
            <Text style={[styles.big, hurry && { color: colors.bad }]} accessibilityLabel={`${Math.ceil(left / 1000)} seconds left`}>
              {Math.ceil(left / 1000)}
            </Text>
            <Text style={styles.big} accessibilityLabel={`${right} right`}>
              {right}
            </Text>
          </View>
          <ProgressBar value={left / RACE_MS} color={hurry ? colors.bad : colors.accent} />
        </View>
        <View style={{ alignItems: 'center' }}>
          <Board
            fen={played?.fen ?? position.fen}
            size={Math.min(width, 520)}
            orientation={position.side}
            onMove={played ? undefined : onMove}
            lastMove={played ? uciToMove(played.uci) : lastOf(position)}
            marks={played && !played.right ? redOn(played.uci) : undefined}
          />
        </View>
        <Text style={styles.prompt}>{SIDE_NAMES[position.side]} to play</Text>
      </LockableScrollView>
      <View style={styles.tally} accessible accessibilityLabel={`${right} right, ${answers.length - right} wrong`}>
        {answers.map((a, i) => (
          <Mark key={i} right={a.right} size={24} />
        ))}
      </View>
    </>
  );
}

/** A tick or a cross. */
function Mark({ right, size, on }: { right: boolean; size: number; on?: boolean }) {
  const color = right ? colors.good : colors.bad;
  return (
    <View style={[styles.mark, { width: size, height: size }, on && { borderColor: colors.accent }]}>
      <Icon name={right ? icons.tick : icons.cross} size={Math.round(size * 0.46)} color={color} />
    </View>
  );
}

function MarkButton({ answer, index, on, onOpen }: { answer: RaceAnswer; index: number; on?: boolean; onOpen: (i: number) => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      accessibilityLabel={`Position ${index + 1}, ${answer.right ? 'right' : 'wrong'}`}
      onPress={() => onOpen(index)}
      style={({ pressed }) => pressed && { opacity: 0.6 }}
    >
      <Mark right={answer.right} size={42} on={on} />
    </Pressable>
  );
}

function Result({ answers, before, onOpen, onAgain }: { answers: RaceAnswer[]; before: number; onOpen: (i: number) => void; onAgain: () => void }) {
  const right = answers.filter((a) => a.right).length;
  const record = right > before && before > 0;
  // One drill has one colour, so the colour with the most misses goes first.
  const missed = (['w', 'b'] as const).map((s) => answers.filter((a) => !a.right && a.position.side === s)).sort((a, b) => b.length - a.length)[0];
  return (
    <ScrollView contentContainerStyle={styles.results}>
      <Card style={styles.card}>
        <Text style={type.caption}>{record ? 'New best' : 'Time is up'}</Text>
        <Text style={type.number}>{right}</Text>
        <Text style={type.callout}>
          right out of {answers.length}
          {before > 0 && !record ? ` · your best is ${before}` : ''}
        </Text>
        {answers.length > 0 ? (
          <>
            <View style={styles.marks}>
              {answers.map((a, i) => (
                <MarkButton key={i} answer={a} index={i} onOpen={onOpen} />
              ))}
            </View>
            <Text style={type.callout}>Tap one to go back to its position.</Text>
          </>
        ) : null}
        <Button title="Race again" icon={icons.race} onPress={onAgain} />
        {missed.length > 0 ? (
          <Button
            title="Drill what you missed"
            kind="secondary"
            onPress={() =>
              router.push(`/drill/${SIDE_IDS[missed[0].position.side]}?focus=${encodeURIComponent([...new Set(missed.map((a) => a.position.at))].join(','))}`)
            }
          />
        ) : null}
        <Button title="Done" kind="ghost" onPress={() => router.back()} />
      </Card>
    </ScrollView>
  );
}

/** One position from the race, to try again at leisure. */
function LookBack({ answers, index, onOpen, onClose }: { answers: RaceAnswer[]; index: number; onOpen: (i: number) => void; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const { position, san, right } = answers[index];
  const [wrong, setWrong] = useState<string | null>(null);
  const [solved, setSolved] = useState<{ uci: string; fen: string } | null>(null);
  const [help, setHelp] = useState<null | 'hint' | 'answer'>(null);

  const onMove = (move: MoveInput) => {
    const m = playOn(position.fen, move);
    if (!m) return;
    if (position.answers.some((a) => a.uci === m.uci)) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setWrong(null);
      setSolved(m);
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    void playSound('wrong');
    setWrong(m.uci);
  };

  const marks: Record<string, string> = wrong ? redOn(wrong) : {};
  const arrows: Arrow[] = [];
  if (!solved && help === 'hint') marks[position.answers[0].uci.slice(0, 2)] = colors.right;
  if (!solved && help === 'answer') position.answers.forEach((a) => arrows.push({ ...uciToMove(a.uci), color: colors.good }));

  const ply = position.path.length;
  const names = position.answers.map((a) => a.san).join(' or ');
  const prompt = solved
    ? 'Correct!'
    : help === 'answer'
      ? `Your move here is ${names}.`
      : wrong
        ? 'Not in your repertoire. Try again.'
        : right
          ? `You played ${san}, which was right.`
          : `You played ${san}, which is not in your repertoire.`;
  return (
    <>
      <LockableScrollView contentContainerStyle={{ paddingBottom: space.md }}>
        <View style={{ alignItems: 'center', paddingTop: space.sm }}>
          <Board
            fen={solved?.fen ?? position.fen}
            size={Math.min(width, 520)}
            orientation={position.side}
            onMove={solved ? undefined : onMove}
            lastMove={solved ? uciToMove(solved.uci) : lastOf(position)}
            marks={marks}
            arrows={arrows}
          />
        </View>
        <Text style={[styles.prompt, solved ? { color: colors.good } : wrong && help !== 'answer' && { color: colors.bad }]}>{prompt}</Text>
        <Text style={styles.moves}>{position.path.map((m, i) => moveLabel(i + 1, m.san)).join(' ') || 'The start of the game'}</Text>
        {solved || help === 'answer' ? (
          <Button
            title="Analyse"
            icon={icons.analyse}
            kind="secondary"
            onPress={() => router.push(analysePath([...position.path.map((m) => m.uci), solved?.uci ?? position.answers[0].uci], ply, position.side))}
            style={styles.section}
          />
        ) : (
          <View style={[styles.section, { flexDirection: 'row', gap: space.sm }]}>
            <Button title="Hint" kind="secondary" disabled={help !== null} onPress={() => setHelp('hint')} style={{ flex: 1 }} />
            <Button title="Show answer" kind="secondary" onPress={() => (setHelp('answer'), setWrong(null))} style={{ flex: 1 }} />
          </View>
        )}
        <Button title="Back to results" kind="ghost" onPress={onClose} style={styles.section} />
      </LockableScrollView>
      <Strip answers={answers} index={index} onOpen={onOpen} />
    </>
  );
}

/** Every answer in one row at the bottom, the open one in view. */
function Strip({ answers, index, onOpen }: { answers: RaceAnswer[]; index: number; onOpen: (i: number) => void }) {
  const { width } = useWindowDimensions();
  const x = Math.max(0, index * (42 + space.sm) - width / 2 + 42);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentOffset={{ x, y: 0 }} style={{ flexGrow: 0 }} contentContainerStyle={styles.strip}>
      {answers.map((a, i) => (
        <MarkButton key={i} answer={a} index={i} on={i === index} onOpen={onOpen} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, justifyContent: 'center', padding: space.xl },
  results: { flexGrow: 1, justifyContent: 'center', padding: space.page },
  card: { gap: space.md, padding: space.xl },
  status: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  big: { color: colors.text, fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] },
  prompt: { color: colors.text, fontSize: 18, fontWeight: '700', marginHorizontal: 12, marginTop: 12 },
  moves: { color: colors.muted, fontSize: 14, marginHorizontal: 12, marginTop: 6 },
  section: { marginHorizontal: 12, marginTop: 12 },
  tally: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, minHeight: 24 + 2 * space.md, paddingHorizontal: 12, paddingVertical: space.md },
  marks: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  strip: { gap: space.sm, paddingHorizontal: 12, paddingVertical: space.md },
  mark: { borderRadius: radius.sm, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'transparent' },
});
