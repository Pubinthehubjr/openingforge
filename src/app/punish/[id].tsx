import { Chess } from 'chess.js';
import * as Haptics from 'expo-haptics';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatOneIn } from '../../book/bookView';
import { play, stepsTo } from '../../book/blunders';
import { PunishRound, PunishTarget, recordPunish, usePunishRound } from '../../book/punishService';
import { Arrow, Board, uciToMove } from '../../components/Board';
import { LockableScrollView } from '../../components/ScrollLock';
import { Button, Card, ProgressBar, icons } from '../../components/ui';
import { analysePath, ucisOf } from '../../lib/analysis';
import { SIDE_IDS, findGroup, openingGroups, openingTitle, parseKey, playedAsBoth } from '../../lib/groups';
import { recordPractice } from '../../lib/practiceService';
import { Puzzle } from '../../lib/punishRound';
import { ALL } from '../../lib/race';
import { MoveInput, Repertoire, START_FEN, moveLabel } from '../../lib/repertoire';
import { playSound } from '../../lib/sounds';
import { useRepertoires } from '../../lib/store';
import { useTimed } from '../../lib/trainingService';
import { colors, space, type } from '../../theme';

/** How many moves before the blunder to start from, to show where it comes: more if they go past the user's lines. */
const LEAD_IN = 4;
const MAX_LEAD_IN = 10;

/** Blunders people really make in one opening: the computer plays them, and the user punishes them. */
export default function Punish() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useTimed('drill');
  const { get, repertoires } = useRepertoires();
  const key = parseKey(id ?? '');
  const targets = useMemo((): PunishTarget[] => {
    if (id === ALL) return openingGroups(repertoires).map(({ group }) => ({ rep: get(SIDE_IDS[group.side])!, group }));
    const chosen = parseKey(id ?? '');
    const rep = chosen ? get(SIDE_IDS[chosen.side]) : undefined;
    const group = rep && chosen?.name ? findGroup(rep, chosen.name) : undefined;
    return rep && group ? [{ rep, group }] : [];
  }, [id, repertoires, get]);
  const both = useMemo(() => playedAsBoth(repertoires), [repertoires]);
  const { puzzles, searching, failed, gradeMove, prepare, restart } = usePunishRound(targets);
  const [index, setIndex] = useState(0);
  const [clean, setClean] = useState(0);

  const again = () => {
    restart();
    setIndex(0);
    setClean(0);
  };
  const title = id === ALL ? 'Punish: All openings' : key?.name ? `Punish: ${openingTitle(key.name, key.side, both)}` : 'Punish';
  const puzzle = puzzles?.[index];
  const rep = puzzle && get(SIDE_IDS[puzzle.side]);
  const count = puzzles?.length ?? 0;

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title }} />
      {puzzle && rep ? (
        <PuzzleView
          key={`${index}:${puzzle.key}`}
          puzzle={puzzle}
          rep={rep}
          index={index}
          count={count}
          searching={searching}
          gradeMove={gradeMove}
          prepare={prepare}
          onNext={(right) => {
            if (right) setClean((n) => n + 1);
            setIndex((i) => i + 1);
          }}
        />
      ) : searching && !failed ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
          <Text style={type.callout}>Looking for blunders people make here…</Text>
        </View>
      ) : (
        <View style={styles.center}>
          <Card style={styles.end}>
            <Text style={type.title}>{count > 0 ? 'Round complete' : failed ? 'Something went wrong' : 'No blunders to punish'}</Text>
            <Text style={type.callout}>
              {count > 0
                ? `You punished ${clean} of ${count} with no mistakes or hints.`
                : failed
                  ? 'Stockfish could not check the moves. Try again.'
                  : 'People make no clear blunders against these lines often enough. Adding more lines may turn some up.'}
            </Text>
            {count > 0 || failed ? <Button title={count > 0 ? 'Another round' : 'Try again'} onPress={again} /> : null}
            <Button title="Done" kind="secondary" onPress={() => router.back()} />
          </Card>
        </View>
      )}
    </SafeAreaView>
  );
}

function PuzzleView({ puzzle, rep, index, count, searching, gradeMove, prepare, onNext }: {
  puzzle: Puzzle;
  rep: Repertoire;
  index: number;
  count: number;
  searching: boolean;
  gradeMove: PunishRound['gradeMove'];
  prepare: PunishRound['prepare'];
  onNext: (right: boolean) => void;
}) {
  const { width } = useWindowDimensions();
  // The moves up to and including the blunder, each with the position after it.
  const steps = useMemo(() => {
    const san = new Chess(puzzle.fen).move({ from: puzzle.uci.slice(0, 2), to: puzzle.uci.slice(2, 4), promotion: puzzle.uci[4] }).san;
    return [...stepsTo(puzzle.after), { san, uci: puzzle.uci, fen: play(puzzle.fen, puzzle.uci)!, saved: false }];
  }, [puzzle]);
  const [pos, setPos] = useState(() => {
    const known = steps.filter((s) => s.saved).length;
    return Math.max(0, steps.length - 1 - MAX_LEAD_IN, Math.min(known, steps.length - 1 - LEAD_IN));
  });
  const [wrong, setWrong] = useState<string | null>(null);
  const [slipped, setSlipped] = useState(false);
  const [help, setHelp] = useState<null | 'hint' | 'answer'>(null);
  const [played, setPlayed] = useState<{ san: string; uci: string; fen: string; good: 'best' | 'good' } | null>(null);
  // On the board while Stockfish decides how good it is.
  const [trying, setTrying] = useState<{ uci: string; fen: string } | null>(null);
  const [unsure, setUnsure] = useState(false);
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  const ready = pos === steps.length;

  useEffect(() => {
    if (ready) return;
    const t = setTimeout(() => setPos((p) => p + 1), pos === steps.length - 1 ? 700 : 400);
    return () => clearTimeout(t);
  }, [pos, ready, steps.length]);

  // While the user watches and thinks, unless the blunder has been dealt with.
  const unsolved = useRef(true);
  useEffect(() => {
    unsolved.current = !played;
  }, [played]);
  useEffect(() => {
    void prepare(puzzle, () => shown.current && unsolved.current);
    // Once for each blunder.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle.key]);

  const last = played ?? trying ?? (pos > 0 ? steps[pos - 1] : null);
  const fen = last?.fen ?? START_FEN;

  const onMove = useCallback(
    async (move: MoveInput) => {
      const chess = new Chess(fen);
      let uci: string;
      let san: string;
      try {
        const m = chess.move({ from: move.from, to: move.to, promotion: move.promotion ?? 'q' });
        uci = m.from + m.to + (m.promotion ?? '');
        san = m.san;
      } catch {
        return;
      }
      setWrong(null);
      setUnsure(false);
      setTrying({ uci, fen: chess.fen() });
      const good = await gradeMove(puzzle, uci);
      if (!shown.current) return;
      setTrying(null);
      if (!good) {
        setUnsure(true);
        return;
      }
      if (good === 'miss') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        void playSound('wrong');
        setWrong(uci);
        setSlipped(true);
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void playSound('done');
      setPlayed({ san, uci, fen: chess.fen(), good });
      recordPunish(puzzle.key, !slipped);
      recordPractice();
    },
    [fen, puzzle, slipped, gradeMove],
  );

  const giveHelp = (kind: 'hint' | 'answer') => {
    setHelp(kind);
    setSlipped(true);
  };
  const skip = () => {
    recordPunish(puzzle.key, false);
    onNext(false);
  };

  /** Opens just after the blunder, with the best way to go on as the moves that follow. */
  const analyse = () => {
    const after = steps[steps.length - 1].fen;
    router.push(analysePath([...steps.map((s) => s.uci), ...ucisOf(after, puzzle.line)], steps.length, rep.side));
  };

  const marks: Record<string, string> = {};
  const arrows: Arrow[] = [];
  if (wrong) {
    marks[wrong.slice(0, 2)] = colors.wrong;
    marks[wrong.slice(2, 4)] = colors.wrong;
  }
  if (help && !played) {
    const { from, to } = uciToMove(puzzle.good[0]);
    if (help === 'hint') marks[from] = colors.right;
    else arrows.push({ from, to, color: colors.good });
  }

  const blunder = steps[steps.length - 1].san;
  const line = puzzle.line.map((san, i) => moveLabel(steps.length + 1 + i, san, i === 0)).join(' ');
  return (
    <LockableScrollView contentContainerStyle={{ paddingBottom: space.xl }}>
      <View style={styles.status}>
        <Text style={styles.count}>
          {index + 1}/{count}
          {searching ? '+' : ''}
        </Text>
        <ProgressBar value={(index + (played ? 1 : 0)) / count} />
      </View>
      <View style={{ alignItems: 'center' }}>
        <Board
          fen={fen}
          size={Math.min(width, 520)}
          orientation={rep.side}
          onMove={ready && !played && !trying ? (m) => void onMove(m) : undefined}
          lastMove={last ? uciToMove(last.uci) : null}
          marks={marks}
          arrows={arrows}
        />
      </View>
      <View style={styles.section}>
        <Text style={[styles.prompt, played ? { color: slipped ? colors.accent : colors.good } : wrong && { color: colors.bad }]}>
          {played ? (played.good === 'best' ? 'Punished' : `${played.san} is good, but there is even better`) : trying ? 'Checking your move…' : unsure ? 'That move could not be checked. Try it again.' : !ready ? 'Playing up to the blunder…' : wrong ? 'That lets them off. Try again.' : `${blunder} is a blunder. Punish it.`}
        </Text>
        <Text style={styles.moves}>{steps.slice(0, pos).map((s, i) => moveLabel(i + 1, s.san)).join(' ') || ' '}</Text>
      </View>
      {played ? (
        <Card style={[styles.section, { gap: space.sm }]}>
          <Text style={type.headline}>{line}</Text>
          <Text style={type.callout}>
            {played.good === 'best' && played.uci !== puzzle.good[0] ? 'Your move is as good. ' : ''}
            People play {blunder} in {formatOneIn(Math.max(1, Math.round(1 / puzzle.share)))} games here.
          </Text>
        </Card>
      ) : null}
      {played ? (
        <>
          <Button title="Next" onPress={() => onNext(!slipped)} style={styles.section} />
          <Button title="Analyse" icon={icons.analyse} kind="secondary" onPress={analyse} style={styles.section} />
        </>
      ) : ready && !trying ? (
        <View style={[styles.section, styles.row]}>
          <Button title="Hint" kind="secondary" disabled={help !== null} onPress={() => giveHelp('hint')} style={styles.help} />
          <Button title="Show answer" kind="secondary" disabled={help === 'answer'} onPress={() => giveHelp('answer')} style={styles.help} />
          <Button title="Skip" kind="secondary" onPress={skip} style={styles.help} />
        </View>
      ) : null}
    </LockableScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, justifyContent: 'center', gap: space.md, padding: space.xl, alignItems: 'center' },
  end: { gap: space.md, padding: space.xl, alignSelf: 'stretch' },
  status: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, gap: 6 },
  count: { color: colors.text, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  section: { marginHorizontal: 12, marginTop: 12 },
  prompt: { color: colors.text, fontSize: 18, fontWeight: '700' },
  moves: { color: colors.muted, marginTop: 6, fontSize: 14 },
  row: { flexDirection: 'row', gap: 8 },
  help: { flex: 1, paddingHorizontal: 4 },
});
