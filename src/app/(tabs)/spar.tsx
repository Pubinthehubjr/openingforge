import { Chess } from 'chess.js';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { withBook } from '../../components/BookGate';
import { getBook, useBookState } from '../../book/bookStore';
import { Board, uciToMove } from '../../components/Board';
import { RatingSlider } from '../../components/RatingSlider';
import { SparReview, eventText } from '../../components/SparReview';
import { LockableScrollView } from '../../components/ScrollLock';
import { Button, Card, HelpButton, Icon, ScreenTitle, SectionLabel, SideDot, icons } from '../../components/ui';
import { useEngine } from '../../engine/EngineProvider';
import { positionKey } from '../../lib/lichess';
import { Habits, habitsOf, usualRating } from '../../lib/opponent';
import { useOpponents } from '../../lib/opponentService';
import { SIDE_IDS, SIDE_NAMES, groupStart, openingGroups } from '../../lib/groups';
import type { Check } from '../../lib/mistakes';
import { MoveInput, START_FEN, Side, moveLabel } from '../../lib/repertoire';
import {
  RATING_MAX,
  RATING_MIN,
  RATING_STEP,
  SparEvent,
  SparResult,
  SparTrack,
  bookPool,
  engineMove,
  engineStrength,
  nearestRating,
  opponentChoice,
  ratingScales,
  resultOf,
  startTrack,
  trackMove,
  trunkTo,
} from '../../lib/spar';
import { useRepertoires } from '../../lib/store';
import { useTimed } from '../../lib/trainingService';
import { colors, radius, space, type } from '../../theme';

const RANDOM = 'random';
/** How long a piece takes to slide to its square, in ms. */
const SLIDE_MS = 140;
/** The opponent waits this long after your move before it starts to think, in ms. */
const PAUSE_MS = 500;
/** How long it seems to think over a move that needs no thinking, in ms. */
const BOOK_THINK_MS = 450;

interface Game {
  side: Side;
  /** The real player it copies, if any. */
  opponent?: { name: string; habits: Habits };
  /** The opening chosen, or null for random. */
  opening: string | null;
  trunk: string[];
  rating: number;
  moves: { uci: string; san: string; fen: string }[];
  track: SparTrack;
  result?: SparResult;
  /** Stockfish's verdicts on your moves, by ply, filled in by the review. */
  checks: Record<number, Check>;
}

export default withBook('Play', Spar);

function Spar() {
  useTimed('play');
  const { repertoires, loaded, get } = useRepertoires();
  const groups = useMemo(() => openingGroups(repertoires), [repertoires]);
  const [choice, setChoice] = useState<string>(RANDOM);
  const [rating, setRating] = useState(1500);
  const [game, setGame] = useState<Game | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const book = useBookState();

  // Whom to play: someone from the opponents, or null for Lichess players in general.
  const { opponent: asked } = useLocalSearchParams<{ opponent?: string }>();
  const { list: opponents } = useOpponents();
  const [opponentId, setOpponentId] = useState<string | null>(null);
  const [colour, setColour] = useState<Side | null>(null);
  const opponent = opponents.find((o) => o.id === opponentId);
  const choose = useCallback(
    (id: string | null) => {
      setOpponentId(id);
      const usual = usualRating(opponents.find((o) => o.id === id)?.games ?? []);
      if (usual) setRating(nearestRating(usual));
    },
    [opponents],
  );
  useEffect(() => {
    if (!asked || !opponents.some((o) => o.id === asked)) return;
    setReviewing(false);
    setGame(null);
    choose(asked);
    router.setParams({ opponent: undefined });
  }, [asked, opponents, choose]);

  const start = useCallback(() => {
    const sides = (['w', 'b'] as const).filter((s) => groups.some((g) => g.group.side === s));
    const picked = opponent ? undefined : groups.find((g) => g.key === choice);
    const wanted = opponent && colour && sides.includes(colour) ? colour : undefined;
    const side: Side | undefined = picked ? picked.group.side : (wanted ?? sides[Math.floor(Math.random() * sides.length)]);
    if (!side) return;
    const rep = get(SIDE_IDS[side])!;
    setGame({
      side,
      opponent: opponent && { name: opponent.name, habits: habitsOf(opponent.games, side === 'w' ? 'b' : 'w') },
      opening: picked?.title ?? null,
      trunk: picked ? trunkTo(rep, groupStart(rep, picked.group)) : [],
      rating,
      moves: [],
      track: startTrack(rep),
      checks: {},
    });
  }, [groups, choice, rating, get, opponent, colour]);

  const saveCheck = useCallback((ply: number, check: Check) => setGame((g) => g && { ...g, checks: { ...g.checks, [ply]: check } }), []);

  if (game) {
    const again = () => {
      setReviewing(false);
      start();
    };
    const settings = () => {
      setReviewing(false);
      setGame(null);
    };
    return reviewing ? (
      <SparReview
        side={game.side}
        moves={game.moves}
        track={game.track}
        checks={game.checks}
        onCheck={saveCheck}
        onBack={() => setReviewing(false)}
        onAgain={again}
        onSettings={settings}
      />
    ) : (
      <GameView game={game} setGame={setGame} onNew={settings} onAgain={again} onReview={() => setReviewing(true)} />
    );
  }

  const scales = ratingScales(rating);
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenTitle title="Play" help="spar" />
        {!loaded ? null : groups.length === 0 ? (
          <Card style={{ gap: space.md }}>
            <Text style={type.headline}>No lines yet</Text>
            <Text style={type.callout}>Add some lines in Repertoires, then come back to test them in a game.</Text>
          </Card>
        ) : (
          <>
            <SectionLabel>Opponent</SectionLabel>
            <Card style={styles.list}>
              <Choice label="Lichess players" detail="The moves people play most" on={!opponent} onPress={() => choose(null)} />
              {opponents.map((o) => (
                <Choice key={o.id} label={o.name} detail={`Their own openings, from ${o.games.length} games`} person on={o.id === opponentId} onPress={() => choose(o.id)} />
              ))}
            </Card>
            <Button
              title={opponent ? `What ${opponent.name} plays` : 'Add a real opponent'}
              kind="secondary"
              icon={opponent ? icons.games : icons.add}
              onPress={() => router.push(opponent ? `/opponent?id=${opponent.id}` : '/opponent')}
            />

            {opponent ? (
              <>
                <SectionLabel>You play</SectionLabel>
                <Card style={styles.list}>
                  <Choice label="Either colour" on={!colour} onPress={() => setColour(null)} />
                  {(['w', 'b'] as const)
                    .filter((s) => groups.some((g) => g.group.side === s))
                    .map((s) => (
                      <Choice key={s} label={SIDE_NAMES[s]} side={s} on={colour === s} onPress={() => setColour(s)} />
                    ))}
                </Card>
              </>
            ) : (
              <>
                <SectionLabel>Opening</SectionLabel>
                <Card style={styles.list}>
                  <Choice label="Random" detail="Any of your lines, as White or Black" on={choice === RANDOM} onPress={() => setChoice(RANDOM)} />
                  {groups.map((g) => (
                    <Choice
                      key={g.key}
                      label={g.title}
                      side={g.group.side}
                      on={choice === g.key}
                      onPress={() => setChoice(g.key)}
                    />
                  ))}
                </Card>
              </>
            )}

            <SectionLabel>Opponent strength</SectionLabel>
            <Card style={{ gap: space.sm }}>
              <View style={styles.ratings}>
                <Rating label="Lichess" value={String(scales.lichess)} />
                <Rating label="Chess.com" value={`~${scales.chesscom}`} />
                <Rating label="FIDE" value={scales.fide ? `~${scales.fide}` : '<1400'} />
              </View>
              <RatingSlider
                value={rating}
                min={RATING_MIN}
                max={RATING_MAX}
                step={RATING_STEP}
                onChange={setRating}
                accessibilityLabel="Opponent strength"
              />
              <Text style={styles.note}>
                {opponent
                  ? `${opponent.name}'s own moves come first, as often as they play them. Once you are past those and your lines, Stockfish plays at about this strength.`
                  : `While you are in your lines the opponent plays real moves, as often as ${rating >= 2000 ? 'players rated 2000+' : 'Lichess players'} choose them. Once you are out of them, Stockfish plays at about this strength.`}{' '}
                The other sites' ratings are a rough guide.
              </Text>
            </Card>
            {book.kind !== 'ready' ? (
              <Text style={styles.note}>
                Without the opening book, the opponent picks among the replies you have prepared. Download it in Settings →
                Opening book.
              </Text>
            ) : null}
            <Button title="Start" icon={icons.play} onPress={start} style={{ marginTop: space.lg }} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function GameView({
  game,
  setGame,
  onNew,
  onAgain,
  onReview,
}: {
  game: Game;
  setGame: React.Dispatch<React.SetStateAction<Game | null>>;
  onNew: () => void;
  onAgain: () => void;
  onReview: () => void;
}) {
  const { get } = useRepertoires();
  const rep = get(SIDE_IDS[game.side])!;
  const engine = useEngine();
  const bookState = useBookState();
  const { width } = useWindowDimensions();
  const boardSize = Math.min(width, 520);
  const [thinking, setThinking] = useState(false);
  const gen = useRef(0);

  const fen = game.moves.length ? game.moves[game.moves.length - 1].fen : START_FEN;
  const userTurn = fen.split(' ')[1] === game.side;
  const over = !!game.result;
  const pool = bookPool(game.rating);
  const strength = engineStrength(game.rating);
  const bookReady = bookState.kind === 'ready';

  const lookup = useCallback(
    (f: string) => {
      const b = bookReady ? getBook() : null;
      return b ? b.movesFromFen(f) : undefined;
    },
    [bookReady],
  );

  /** Plays a move for either side, following it through the user's lines. */
  const apply = useCallback(
    (uci: string) => {
      setGame((g) => {
        if (!g || g.result) return g;
        const from = g.moves.length ? g.moves[g.moves.length - 1].fen : START_FEN;
        const chess = new Chess(from);
        let m;
        try {
          m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        } catch {
          return g;
        }
        const played = m.from + m.to + (m.promotion ?? '');
        const track = trackMove(rep, g.track, from, g.moves.length, played, lookup, bookPool(g.rating));
        const result = resultOf(chess, g.side, [START_FEN, ...g.moves.map((x) => x.fen), chess.fen()]);
        return { ...g, moves: [...g.moves, { uci: played, san: m.san, fen: chess.fen() }], track, result };
      });
    },
    [rep, lookup, setGame],
  );

  // The opponent's moves.
  useEffect(() => {
    if (over || userTurn) return;
    const rand = Math.random;
    const choice = opponentChoice({
      rep,
      nodeId: game.track.nodeId,
      fen,
      ply: game.moves.length,
      trunk: game.trunk,
      lookup,
      pool,
      rand,
      habits: game.opponent?.habits,
    });
    if (choice.kind === 'engine' && engine.status !== 'ready') return;
    const my = ++gen.current;
    setThinking(true);
    let cancelled = false;
    const done = (uci?: string) => {
      if (cancelled || my !== gen.current) return;
      setThinking(false);
      if (uci) apply(uci);
    };
    if (choice.kind !== 'engine') {
      const t = setTimeout(() => done(choice.uci), PAUSE_MS + BOOK_THINK_MS);
      return () => {
        cancelled = true;
        clearTimeout(t);
        setThinking(false);
      };
    }
    const t = setTimeout(() => {
      void engine
        .bestMove(fen, { elo: strength.elo, movetime: strength.movetime, multipv: strength.slip > 0 ? 4 : 1 })
        .then(({ best, top }) => {
          const pick = strength.slip > 0 ? engineMove([best ?? top[0], ...top.filter((u) => u !== best)], strength, rand) : best;
          done(pick);
        });
    }, PAUSE_MS);
    return () => {
      cancelled = true;
      clearTimeout(t);
      engine.stop();
      setThinking(false);
    };
    // Runs once per position; the rest is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, over, userTurn, engine.status]);

  const onMove = (m: MoveInput) => {
    if (!userTurn || over || thinking) return;
    apply(m.from + m.to + (m.promotion ?? ''));
  };

  const resign = () =>
    Alert.alert('Resign this game?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Resign', style: 'destructive', onPress: () => setGame((g) => (g ? { ...g, result: { outcome: 'loss', how: 'by resigning' } } : g)) },
    ]);

  // Shown a moment after the last move, so the final position can be seen first. Coming back from the
  // review, it stays closed.
  const [popup, setPopup] = useState(false);
  const wasOver = useRef(over);
  useEffect(() => {
    if (!over || wasOver.current) {
      wasOver.current = over;
      return;
    }
    wasOver.current = true;
    const t = setTimeout(() => setPopup(true), 900);
    return () => clearTimeout(t);
  }, [over]);
  const leave = (next: () => void) => () => {
    setPopup(false);
    next();
  };

  const last = game.moves[game.moves.length - 1];
  const scales = ratingScales(game.rating);
  const inLines = game.track.nodeId !== null;
  const title = game.opponent ? `${game.opponent.name} · you are ${SIDE_NAMES[game.side]}` : (game.opening ?? `Random · ${SIDE_NAMES[game.side]}`);
  // Whether they have been here before, for as long as their games last.
  const theirMoves = !!game.opponent && (game.opponent.habits.has(positionKey(fen)) || (userTurn && game.moves.length > 0 && game.opponent.habits.has(positionKey(game.moves[game.moves.length - 2]?.fen ?? START_FEN))));

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <LockableScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
        <View style={styles.gameHead}>
          <SideDot side={game.side} />
          <Text style={[type.headline, { flex: 1 }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.vs}>vs ~{scales.lichess}</Text>
          <HelpButton page="game" />
        </View>
        <View style={{ alignItems: 'center' }}>
          <Board
            fen={fen}
            size={boardSize}
            orientation={game.side}
            onMove={over ? undefined : onMove}
            lastMove={last ? uciToMove(last.uci) : null}
            slideMs={SLIDE_MS}
          />
        </View>

        <View style={styles.section}>
          <Text style={[styles.status, over && { color: colors.accent }]}>
            {over
              ? `${OUTCOMES[game.result!.outcome]} ${game.result!.how}`
              : thinking
                ? 'Opponent is thinking…'
                : !inLines && engine.status === 'loading'
                  ? 'Starting Stockfish…'
                  : userTurn
                    ? 'Your move'
                    : 'Opponent to move'}
          </Text>
          <Text style={styles.sub}>
            {inLines
              ? `In your lines · ${game.track.knew} ${game.track.knew === 1 ? 'move' : 'moves'} from memory`
              : `Out of your lines · ${theirMoves ? `still ${game.opponent!.name}'s moves` : 'Stockfish plays now'} (${game.track.knew} ${game.track.knew === 1 ? 'move' : 'moves'} from memory)`}
          </Text>
        </View>

        {game.moves.length > 0 ? (
          <Text style={[styles.section, styles.moves]}>
            {game.moves.map((m, i) => moveLabel(i + 1, m.san, i === 0)).join(' ')}
          </Text>
        ) : null}

        {game.track.events.length > 0 ? (
          <View style={[styles.section, { gap: space.sm }]}>
            <SectionLabel>Notes</SectionLabel>
            {game.track.events.map((e, i) => (
              <EventRow key={i} event={e} />
            ))}
          </View>
        ) : null}

        {over ? (
          <View style={[styles.section, { gap: space.sm, marginTop: space.lg }]}>
            <OverButtons canReview={game.moves.length > 0} onReview={onReview} onAgain={onAgain} onSettings={onNew} />
          </View>
        ) : (
          <View style={[styles.section, styles.actions]}>
            <Button title="Resign" kind="secondary" onPress={resign} style={{ flex: 1 }} />
            <Button title="New game" kind="ghost" onPress={onNew} style={{ flex: 1 }} />
          </View>
        )}
      </LockableScrollView>
      {game.result ? (
        <Modal visible={popup} transparent animationType="fade" onRequestClose={() => setPopup(false)}>
          <View style={styles.backdrop}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setPopup(false)} accessibilityLabel="Close" />
            <View style={styles.popup}>
              <View style={[styles.stripe, { backgroundColor: OUTCOME_COLORS[game.result.outcome] }]} />
              <Text style={type.largeTitle}>{OUTCOMES[game.result.outcome]}</Text>
              <Text style={[type.callout, { marginTop: -space.sm }]}>
                {game.result.how} · {title}
              </Text>
              <Text style={type.body}>{openingSummary(game.track)}</Text>
              <OverButtons
                canReview={game.moves.length > 0}
                onReview={leave(onReview)}
                onAgain={leave(onAgain)}
                onSettings={leave(onNew)}
              />
            </View>
          </View>
        </Modal>
      ) : null}
    </SafeAreaView>
  );
}

const OUTCOMES = { win: 'You won', loss: 'You lost', draw: 'Draw' };
const OUTCOME_COLORS = { win: colors.good, loss: colors.bad, draw: colors.muted };

/** One sentence on how the opening went. */
function openingSummary({ knew, events }: SparTrack): string {
  const memory = `You played ${knew} ${knew === 1 ? 'move' : 'moves'} from your lines.`;
  const e = events[0];
  if (!e) return memory;
  const move = Math.floor(e.ply / 2) + 1;
  if (e.kind === 'left') return `${memory} You left them on move ${move}.`;
  if (e.kind === 'newMove') return `${memory} Your opponent surprised you on move ${move}.`;
  return knew > 0 ? `${memory} You reached the end of them.` : memory;
}

function OverButtons({ canReview, onReview, onAgain, onSettings }: {
  canReview: boolean;
  onReview: () => void;
  onAgain: () => void;
  onSettings: () => void;
}) {
  return (
    <>
      <Button title="Review openings and mistakes" disabled={!canReview} onPress={onReview} />
      <Button title="Play again" kind="secondary" onPress={onAgain} />
      <Button title="Change settings" kind="ghost" onPress={onSettings} />
    </>
  );
}

function EventRow({ event }: { event: SparEvent }) {
  return (
    <Card style={styles.event}>
      <Text style={[type.callout, { color: colors.text }]}>{eventText(event)}</Text>
    </Card>
  );
}

function Choice({ label, detail, side, person, on, onPress }: { label: string; detail?: string; side?: Side; person?: boolean; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.choice, on && styles.choiceOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
      {side ? <SideDot side={side} /> : person ? <Icon name={icons.opponent} size={14} color={colors.muted} /> : <Text style={styles.dice}>🎲</Text>}
      <View style={{ flex: 1 }}>
        <Text style={[type.body, on && { fontWeight: '700' }]}>{label}</Text>
        {detail ? <Text style={styles.note}>{detail}</Text> : null}
      </View>
      <View style={[styles.radio, on && styles.radioOn]} />
    </Pressable>
  );
}

function Rating({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={styles.ratingValue}>{value}</Text>
      <Text style={type.caption}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.xl, paddingTop: space.sm, paddingBottom: space.xxl, gap: space.sm },
  list: { padding: space.xs, gap: 2 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.sm },
  choiceOn: { backgroundColor: colors.accentSoft },
  dice: { fontSize: 14 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.border },
  radioOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  ratings: { flexDirection: 'row', paddingTop: space.sm },
  ratingValue: { color: colors.text, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  note: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  gameHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  vs: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  section: { marginHorizontal: space.lg, marginTop: space.md },
  status: { color: colors.text, fontSize: 17, fontWeight: '700' },
  sub: { color: colors.muted, fontSize: 13, marginTop: 2 },
  moves: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  event: { padding: space.md },
  backdrop: { flex: 1, justifyContent: 'center', padding: space.xl, backgroundColor: 'rgba(0,0,0,0.6)' },
  popup: { backgroundColor: colors.card, borderRadius: radius.xl, padding: space.xl, gap: space.md, overflow: 'hidden' },
  stripe: { position: 'absolute', left: 0, right: 0, top: 0, height: 5 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
});
