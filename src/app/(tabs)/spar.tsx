import { Chess } from 'chess.js';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { withBook } from '../../components/BookGate';
import { getBook, useBookState } from '../../book/bookStore';
import { Board, uciToMove } from '../../components/Board';
import { CopyPgn } from '../../components/CopyPgn';
import { OpponentSearch } from '../../components/OpponentSearch';
import { RatingSlider } from '../../components/RatingSlider';
import { SparReview, eventText } from '../../components/SparReview';
import { LockableScrollView } from '../../components/ScrollLock';
import { Knight } from '../../components/Knight';
import { Button, Card, HelpButton, Icon, IconName, ListGroup, ListRow, ScreenTitle, SectionLabel, Segmented, SideDot, icons } from '../../components/ui';
import { useEngine } from '../../engine/EngineProvider';
import { positionKey } from '../../lib/lichess';
import { Habits, habitsOf, usualRating } from '../../lib/opponent';
import { opponentById, useOpponents } from '../../lib/opponentService';
import { SIDE_IDS, SIDE_NAMES, groupStart, openingFen, openingGroups } from '../../lib/groups';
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
  gamePgn,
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
const OPPONENTS = [
  { value: 'anyone' as const, label: 'Typical player' },
  { value: 'someone' as const, label: 'Someone specific' },
];
const PREVIEW = 76;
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

const pgnOf = (g: Game) => gamePgn({ side: g.side, opponent: g.opponent?.name, moves: g.moves, result: g.result, date: new Date() });

export default withBook('Play', Spar);

function Spar() {
  useTimed('play');
  const { repertoires, loaded, get } = useRepertoires();
  const groups = useMemo(() => openingGroups(repertoires), [repertoires]);
  const [choice, setChoice] = useState<string>(RANDOM);
  const [rating, setRating] = useState(1500);
  const [game, setGame] = useState<Game | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [picking, setPicking] = useState(false);
  const book = useBookState();

  // Whom to play: players in general, or someone whose games have been read.
  const { opponent: asked } = useLocalSearchParams<{ opponent?: string }>();
  const { list: opponents } = useOpponents();
  const [who, setWho] = useState<'anyone' | 'someone'>('anyone');
  const [opponentId, setOpponentId] = useState<string | null>(null);
  const [colour, setColour] = useState<Side | null>(null);
  const opponent = who === 'someone' ? opponents.find((o) => o.id === opponentId) : undefined;
  const choose = useCallback((id: string | null) => {
    setOpponentId(id);
    const usual = usualRating(opponentById(id)?.games ?? []);
    if (usual) setRating(nearestRating(usual));
  }, []);
  useEffect(() => {
    if (!asked || !opponents.some((o) => o.id === asked)) return;
    setReviewing(false);
    setGame(null);
    setWho('someone');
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
        pgn={() => pgnOf(game)}
      />
    ) : (
      <GameView game={game} setGame={setGame} onNew={settings} onAgain={again} onReview={() => setReviewing(true)} />
    );
  }

  const scales = ratingScales(rating);
  const picked = groups.find((g) => g.key === choice);
  const sides = (['w', 'b'] as const).filter((s) => groups.some((g) => g.group.side === s));
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <ScreenTitle title="Play" help="spar" />
        {!loaded ? null : groups.length === 0 ? (
          <Card style={{ gap: space.md, padding: space.xl, overflow: 'hidden' }}>
            <Knight size={170} />
            <Text style={type.title}>No lines yet</Text>
            <Text style={type.callout}>Add some lines in Repertoires, then come back to test them in a game.</Text>
          </Card>
        ) : (
          <>
            <Text style={[styles.label, { marginTop: 0 }]}>Opponent</Text>
            <Segmented options={OPPONENTS} value={who} onChange={setWho} />
            {who === 'someone' && opponents.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={styles.chipRow} keyboardShouldPersistTaps="handled">
                {opponents.map((o) => (
                  <Chip key={o.id} label={o.name} on={o.id === opponentId} onPress={() => choose(o.id)} />
                ))}
                {opponent ? <Chip label="Someone new" icon={icons.add} onPress={() => choose(null)} /> : null}
              </ScrollView>
            ) : null}

            {who === 'someone' && !opponent ? (
              <View style={{ marginTop: space.md }}>
                <OpponentSearch title="Who are you playing?" onFound={choose} />
              </View>
            ) : (
              <>
                {opponent ? (
                  <>
                    <View style={{ marginTop: space.md }}>
                      <ListGroup>
                        <ListRow icon={icons.opponent} title={`What ${opponent.name} plays`} onPress={() => router.push(`/opponent?id=${opponent.id}`)} last />
                      </ListGroup>
                    </View>
                    {sides.length > 1 ? (
                      <>
                        <Text style={styles.label}>You play</Text>
                        <Segmented
                          options={[{ value: 'any', label: 'Either' }, ...sides.map((s) => ({ value: s as string, label: SIDE_NAMES[s] }))]}
                          value={colour ?? 'any'}
                          onChange={(v) => setColour(v === 'any' ? null : (v as Side))}
                        />
                      </>
                    ) : null}
                  </>
                ) : (
                  <>
                    <Text style={styles.label}>Opening</Text>
                    <Card onPress={() => setPicking(true)} style={styles.opening}>
                      <View style={styles.preview} pointerEvents="none">
                        <Board fen={(picked && openingFen(picked.view, picked.group)) || START_FEN} size={PREVIEW} orientation={picked?.group.side ?? 'w'} coordinates={false} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={type.headline} numberOfLines={2}>
                          {picked?.title ?? 'Any opening'}
                        </Text>
                        <Text style={type.callout}>{picked ? `You play ${SIDE_NAMES[picked.group.side]}` : 'A surprise from your lines'}</Text>
                      </View>
                      <Text style={styles.change}>Change</Text>
                    </Card>
                  </>
                )}

                <Text style={styles.label}>Strength</Text>
                <Card style={styles.strength}>
                  <Text style={styles.rating}>{scales.fide ?? 'Under 1400'}</Text>
                  <Text style={[type.headline, { textAlign: 'center' }]}>FIDE</Text>
                  <Text style={[type.callout, { textAlign: 'center' }]}>
                    Blitz: Lichess {scales.lichess} · Chess.com {scales.chesscom}
                  </Text>
                  <RatingSlider
                    value={rating}
                    min={RATING_MIN}
                    max={RATING_MAX}
                    step={RATING_STEP}
                    onChange={setRating}
                    accessibilityLabel="Opponent strength"
                    valueText={`${scales.fide ?? 'Under 1400'} FIDE, ${scales.lichess} on Lichess`}
                  />
                </Card>
                {book.kind !== 'ready' ? (
                  <Text style={styles.note}>
                    Without the opening book, the opponent picks among the replies you have prepared. Download it in Settings →
                    Opening book.
                  </Text>
                ) : null}
                <Button title="Start game" icon={icons.play} onPress={start} style={{ marginTop: space.lg }} />
              </>
            )}
          </>
        )}
      </ScrollView>
      <Modal visible={picking} transparent animationType="slide" onRequestClose={() => setPicking(false)}>
        <View style={styles.sheetBack}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPicking(false)} accessibilityLabel="Close" />
          <View style={styles.sheet}>
            <Text style={[type.title, { marginBottom: space.md, marginHorizontal: space.md }]}>Choose an opening</Text>
            <ScrollView>
              {[{ key: RANDOM, title: 'Any opening', side: undefined }, ...groups.map((g) => ({ key: g.key, title: g.title, side: g.group.side }))].map((g) => (
                <Choice
                  key={g.key}
                  label={g.title}
                  side={g.side}
                  on={choice === g.key}
                  onPress={() => {
                    setChoice(g.key);
                    setPicking(false);
                  }}
                />
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function Chip({ label, icon, on, onPress }: { label: string; icon?: IconName; on?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole={icon ? 'button' : 'radio'}
      accessibilityState={icon ? undefined : { selected: !!on }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.7 }]}
    >
      {icon ? <Icon name={icon} size={13} color={colors.accent} /> : null}
      <Text style={[styles.chipText, on && { color: colors.accent }]}>{label}</Text>
    </Pressable>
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
  const pgn = () => pgnOf(game);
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
          <Text style={styles.vs}>{scales.fide ? `vs ~${scales.fide} FIDE` : 'vs under 1400 FIDE'}</Text>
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
          <View style={styles.statusRow}>
            <Text style={[styles.status, { flex: 1 }, over && { color: colors.accent }]}>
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
            {over && game.moves.length > 0 ? <CopyPgn pgn={pgn} /> : null}
          </View>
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
                pgn={pgn}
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

function OverButtons({ canReview, onReview, onAgain, onSettings, pgn }: {
  canReview: boolean;
  onReview: () => void;
  onAgain: () => void;
  onSettings: () => void;
  /** To offer copying the game too. */
  pgn?: () => string;
}) {
  return (
    <>
      <Button title="Review openings and mistakes" disabled={!canReview} onPress={onReview} />
      <Button title="Play again" kind="secondary" onPress={onAgain} />
      <Button title="Change settings" kind="ghost" onPress={onSettings} />
      {canReview && pgn ? <CopyPgn pgn={pgn} /> : null}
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

function Choice({ label, side, on, onPress }: { label: string; side?: Side; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.choice, on && styles.choiceOn, pressed && { opacity: 0.7 }]}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
    >
      <View style={{ width: 14, alignItems: 'center' }}>{side ? <SideDot side={side} /> : <Icon name={icons.random} size={14} color={colors.muted} />}</View>
      <Text style={[type.body, { flex: 1, fontSize: 16 }, on && { fontWeight: '700' }]}>{label}</Text>
      {on ? <Icon name={icons.tick} size={15} color={colors.accent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.page, paddingTop: space.sm, paddingBottom: space.xxl },
  label: { ...type.headline, marginTop: space.xl, marginBottom: space.md, marginLeft: space.xs },
  // Reaches the edges of the screen, past the page's own margins.
  chips: { marginTop: space.md, marginHorizontal: -space.page, flexGrow: 0 },
  chipRow: { gap: space.sm, paddingHorizontal: space.page },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 42, paddingHorizontal: space.lg, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1.5, borderColor: 'transparent' },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  opening: { flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.md },
  preview: { width: PREVIEW, height: PREVIEW, borderRadius: radius.sm, overflow: 'hidden' },
  change: { color: colors.accent, fontSize: 15, fontWeight: '600', paddingRight: space.sm },
  strength: { gap: space.xs, padding: space.xl },
  rating: { ...type.number, textAlign: 'center' },
  sheetBack: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { maxHeight: '75%', backgroundColor: colors.card, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.md, paddingTop: space.xl, paddingBottom: space.xxl },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: 14, borderRadius: radius.sm },
  choiceOn: { backgroundColor: colors.accentSoft },
  note: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  gameHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  vs: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  section: { marginHorizontal: space.lg, marginTop: space.md },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  status: { color: colors.text, fontSize: 17, fontWeight: '700' },
  sub: { color: colors.muted, fontSize: 13, marginTop: 2 },
  moves: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  event: { padding: space.md },
  backdrop: { flex: 1, justifyContent: 'center', padding: space.xl, backgroundColor: 'rgba(0,0,0,0.6)' },
  popup: { backgroundColor: colors.card, borderRadius: radius.xl, padding: space.xl, gap: space.md, overflow: 'hidden' },
  stripe: { position: 'absolute', left: 0, right: 0, top: 0, height: 5 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
});
