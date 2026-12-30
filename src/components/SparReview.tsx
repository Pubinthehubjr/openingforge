import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatOneIn } from '../book/bookView';
import { useEngine } from '../engine/EngineProvider';
import { SIDE_IDS } from '../lib/groups';
import { Check, checkMove, levelOf } from '../lib/mistakes';
import { START_FEN, Side, moveLabel } from '../lib/repertoire';
import { Moment, SparEvent, SparTrack, pliesToCheck, reviewMoments } from '../lib/spar';
import { useRepertoires } from '../lib/store';
import { colors, radius, space, type } from '../theme';
import { Arrow, Board, uciToMove } from './Board';
import { CopyPgn } from './CopyPgn';
import { LockableScrollView } from './ScrollLock';
import { HelpButton, Badge, Button, Card, Icon, IconName, ProgressBar, icons } from './ui';

interface Props {
  side: Side;
  moves: { uci: string; san: string; fen: string }[];
  track: SparTrack;
  checks: Record<number, Check>;
  onCheck: (ply: number, check: Check) => void;
  onBack: () => void;
  onAgain: () => void;
  onSettings: () => void;
  pgn: () => string;
}

/** What happened to the opening, in a sentence. */
export function eventText(event: SparEvent): string {
  const move = moveLabel(event.ply + 1, event.kind === 'linesEnd' ? '' : event.san, true);
  if (event.kind === 'left') return `${move}: you left your lines. They have ${event.expected.join(' or ')} here.`;
  if (event.kind === 'newMove') {
    const often = event.chance ? ` You'd meet it in ${formatOneIn(Math.max(1, Math.round(1 / event.chance)))} games.` : '';
    return `${move}: a move you have not prepared.${often}`;
  }
  return event.ply === 0
    ? 'Your lines have no moves yet.'
    : `After move ${Math.ceil(event.ply / 2)}: your lines end here. Stockfish took over.`;
}

/** A finished sparring game: step through it, see where the opening went off, and the mistakes after it. */
export function SparReview({ side, moves, track, checks, onCheck, onBack, onAgain, onSettings, pgn }: Props) {
  const { evaluate, stop, status } = useEngine();
  const { get } = useRepertoires();
  const rep = get(SIDE_IDS[side])!;
  const { width } = useWindowDimensions();
  const boardSize = Math.min(width, 520);
  const todo = useMemo(() => pliesToCheck(moves.length, side, track.events), [moves.length, side, track.events]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const fenBefore = useCallback((ply: number) => (ply === 0 ? START_FEN : moves[ply - 1].fen), [moves]);

  // Checks the moves one by one while this screen is in front; coming back carries on.
  const have = useRef(checks);
  have.current = checks;
  useFocusEffect(
    useCallback(() => {
      if (status !== 'ready') return;
      const left = todo.filter((p) => !have.current[p]);
      if (left.length === 0) return;
      let live = true;
      let searching = true;
      void (async () => {
        let misses = 0;
        for (let i = 0; i < left.length; ) {
          let check: Check | null;
          try {
            check = await checkMove(evaluate, fenBefore(left[i]), moves[left[i]].uci, side);
          } catch {
            if (!live) break;
            if (++misses < 3) continue;
            setFailed(true);
            break;
          }
          if (!live || !check) break;
          misses = 0;
          onCheck(left[i], check);
          i++;
        }
        searching = false;
      })();
      return () => {
        live = false;
        if (searching) stop();
      };
    }, [status, todo, evaluate, stop, fenBefore, moves, side, onCheck, attempt]),
  );

  const moments = useMemo(() => reviewMoments(track.events, checks), [track.events, checks]);
  const checked = todo.filter((p) => checks[p]).length;
  const done = checked === todo.length;
  const mistakes = moments.filter((m) => m.mistake).length;

  // The board shows the position before move `at`; `at` = moves.length is the final position.
  const [at, setAt] = useState(() => Math.min(track.events[0]?.ply ?? 0, moves.length));
  const here = moments.filter((m) => m.ply === at);
  const last = at > 0 ? moves[at - 1] : null;

  const arrows: Arrow[] = [];
  for (const m of here) {
    if (at < moves.length && (m.mistake || m.opening?.kind === 'left')) arrows.push({ ...uciToMove(moves[at].uci), color: colors.bad });
    if (m.opening?.kind === 'left') {
      for (const c of rep.nodes[m.opening.nodeId]?.children ?? []) arrows.push({ ...uciToMove(rep.nodes[c].uci), color: colors.good });
    } else if (m.opening?.kind === 'newMove') arrows.push(uciToMove(m.opening.uci));
    else if (m.mistake) arrows.push({ ...uciToMove(m.mistake.best), color: colors.good });
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to the game" onPress={onBack} hitSlop={12}>
          <Icon name={icons.back} size={20} color={colors.accent} />
        </Pressable>
        <Text style={[type.headline, { flex: 1 }]}>Review</Text>
        <Text style={type.callout}>{at === moves.length ? 'Final position' : `Before ${moveLabel(at + 1, moves[at].san, true)}`}</Text>
        <HelpButton page="review" />
      </View>
      <View style={{ alignItems: 'center' }}>
        <Board fen={fenBefore(at)} size={boardSize} orientation={side} lastMove={last ? uciToMove(last.uci) : null} arrows={arrows} />
      </View>
      <View style={styles.controls}>
        <Step icon={icons.first} label="Start of the game" disabled={at === 0} onPress={() => setAt(0)} />
        <Step icon={icons.back} label="Back one move" disabled={at === 0} onPress={() => setAt((n) => Math.max(0, n - 1))} />
        <Step icon={icons.chevron} label="Forward one move" disabled={at === moves.length} onPress={() => setAt((n) => Math.min(moves.length, n + 1))} />
        <Step icon={icons.last} label="End of the game" disabled={at === moves.length} onPress={() => setAt(moves.length)} />
      </View>

      <LockableScrollView contentContainerStyle={styles.content}>
        {failed ? (
          <Card style={{ gap: space.sm }}>
            <Text style={type.callout}>Stockfish stopped answering, so some moves are not checked.</Text>
            <Button title="Try again" kind="secondary" onPress={() => (setFailed(false), setAttempt((n) => n + 1))} />
          </Card>
        ) : !done ? (
          <View style={{ gap: space.sm }}>
            <Text style={type.callout}>
              {status === 'error' ? 'Stockfish could not start, so your moves are not checked.' : `Looking for mistakes… ${checked} of ${todo.length} moves`}
            </Text>
            <ProgressBar value={checked / todo.length} />
          </View>
        ) : (
          <Text style={type.callout}>
            {mistakes === 0 ? 'No mistakes found.' : `${mistakes} ${mistakes === 1 ? 'mistake' : 'mistakes'} found.`} Tap a card to see it on the board.
          </Text>
        )}

        {track.events.length === 0 ? (
          <Card>
            <Text style={type.body}>Every move you played was in your lines.</Text>
          </Card>
        ) : null}
        {moments.map((m) => (
          <MomentCard
            key={`${m.ply}${m.opening ? 'o' : 'm'}`}
            moment={m}
            san={moves[m.ply]?.san}
            side={side}
            known={!m.opening || !!rep.nodes[m.opening.nodeId]}
            on={m.ply === at}
            onPress={() => setAt(Math.min(m.ply, moves.length))}
          />
        ))}

        <View style={{ gap: space.sm, marginTop: space.md }}>
          <Button title="Play again" onPress={onAgain} />
          <Button title="Change settings" kind="ghost" onPress={onSettings} />
          <CopyPgn pgn={pgn} />
        </View>
      </LockableScrollView>
    </SafeAreaView>
  );
}

function MomentCard({ moment, san, side, known, on, onPress }: {
  moment: Moment;
  san?: string;
  side: Side;
  /** Whether the opening's position is still in the user's lines. */
  known: boolean;
  on: boolean;
  onPress: () => void;
}) {
  const { opening, mistake } = moment;
  const blunder = mistake && levelOf(mistake) === 'blunder';
  const edit = (play?: string) =>
    router.push(`/rep/${SIDE_IDS[side]}?at=${encodeURIComponent(opening!.nodeId)}${play ? `&play=${play}` : ''}`);
  return (
    <Card onPress={onPress} style={[styles.moment, on && { borderColor: colors.accent, borderWidth: 1.5 }]}>
      <View style={styles.badges}>
        {opening ? <Badge label="Opening" /> : null}
        {mistake ? <Badge label={blunder ? 'Blunder' : 'Mistake'} tone="bad" /> : null}
      </View>
      {opening ? <Text style={type.body}>{eventText(opening)}</Text> : null}
      {mistake ? (
        <Text style={type.body}>
          {opening ? 'Stockfish prefers ' : <Text style={{ color: colors.bad, fontWeight: '700' }}>{moveLabel(moment.ply + 1, san ?? '', true)}</Text>}
          {opening ? null : '. Better: '}
          <Text style={{ color: colors.good, fontWeight: '700' }}>{mistake.line[0] ?? mistake.best}</Text>
          <Text style={{ color: colors.muted }}>
            {'\n'}Winning chances: {Math.round(mistake.after)}% instead of {Math.round(mistake.before)}%
          </Text>
        </Text>
      ) : null}
      {opening && known ? (
        <View style={styles.actions}>
          {opening.kind === 'left' ? (
            <>
              <Button
                title="Drill this"
                kind="secondary"
                style={styles.small}
                onPress={() => router.push(`/drill/${SIDE_IDS[side]}?focus=${encodeURIComponent(opening.nodeId)}`)}
              />
              <Button title="See my lines" kind="secondary" style={styles.small} onPress={() => edit()} />
            </>
          ) : (
            <Button
              title={opening.kind === 'newMove' ? 'Add an answer' : 'Extend this line'}
              kind="secondary"
              style={styles.small}
              onPress={() => edit(opening.kind === 'newMove' ? opening.uci : undefined)}
            />
          )}
        </View>
      ) : null}
    </Card>
  );
}

function Step({ icon, label, disabled, onPress }: { icon: IconName; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.step, disabled && { opacity: 0.35 }]}
    >
      <Icon name={icon} size={18} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  controls: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: space.sm, paddingHorizontal: space.md },
  step: { backgroundColor: colors.card, borderRadius: radius.sm, paddingVertical: 9, paddingHorizontal: 24 },
  content: { padding: space.page, paddingTop: space.sm, paddingBottom: space.xxl, gap: space.md },
  moment: { gap: space.sm, padding: space.md },
  badges: { flexDirection: 'row', gap: 6 },
  actions: { flexDirection: 'row', gap: space.sm },
  small: { flex: 1, minHeight: 40, paddingHorizontal: space.xs },
});
