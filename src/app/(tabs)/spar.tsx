import { Chess } from 'chess.js';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getBook, useBookState } from '../../book/bookStore';
import { formatOneIn } from '../../book/bookView';
import { Board, uciToMove } from '../../components/Board';
import { RatingSlider } from '../../components/RatingSlider';
import { LockableScrollView } from '../../components/ScrollLock';
import { Button, Card, ScreenTitle, SectionLabel, SideDot, icons } from '../../components/ui';
import { useEngine } from '../../engine/EngineProvider';
import { SIDE_IDS, SIDE_NAMES, groupStart, openingGroups } from '../../lib/groups';
import { MoveInput, START_FEN, Side, moveLabel } from '../../lib/repertoire';
import {
  RATING_MAX,
  RATING_MIN,
  RATING_STEP,
  SparEvent,
  SparTrack,
  bookPool,
  engineMove,
  engineStrength,
  opponentChoice,
  ratingScales,
  startTrack,
  trackMove,
  trunkTo,
} from '../../lib/spar';
import { useRepertoires } from '../../lib/store';
import { colors, radius, space, type } from '../../theme';

const RANDOM = 'random';
/** How long a piece takes to slide to its square, in ms. */
const SLIDE_MS = 280;
/** The opponent waits this long after your move before it starts to think, in ms. */
const PAUSE_MS = 500;
/** How long it seems to think over a move that needs no thinking, in ms. */
const BOOK_THINK_MS = 450;

interface Game {
  side: Side;
  /** The opening chosen, or null for random. */
  opening: string | null;
  trunk: string[];
  rating: number;
  moves: { uci: string; san: string; fen: string }[];
  track: SparTrack;
  result?: string;
}

export default function Spar() {
  const { repertoires, loaded, get } = useRepertoires();
  const groups = useMemo(() => openingGroups(repertoires), [repertoires]);
  const [choice, setChoice] = useState<string>(RANDOM);
  const [rating, setRating] = useState(1500);
  const [game, setGame] = useState<Game | null>(null);
  const book = useBookState();

  const start = useCallback(() => {
    const sides = (['w', 'b'] as const).filter((s) => groups.some((g) => g.group.side === s));
    const picked = groups.find((g) => g.key === choice);
    const side: Side | undefined = picked ? picked.group.side : sides[Math.floor(Math.random() * sides.length)];
    if (!side) return;
    const rep = get(SIDE_IDS[side])!;
    setGame({
      side,
      opening: picked?.group.name ?? null,
      trunk: picked ? trunkTo(rep, groupStart(rep, picked.group)) : [],
      rating,
      moves: [],
      track: startTrack(rep),
    });
  }, [groups, choice, rating, get]);

  if (game) {
    return <GameView game={game} setGame={setGame} onNew={() => setGame(null)} onAgain={start} />;
  }

  const scales = ratingScales(rating);
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenTitle title="Spar" />
        {!loaded ? null : groups.length === 0 ? (
          <Card style={{ gap: space.md }}>
            <Text style={type.headline}>No lines yet</Text>
            <Text style={type.callout}>Add some lines in Repertoires, then come back to test them in a game.</Text>
          </Card>
        ) : (
          <>
            <SectionLabel>Opening</SectionLabel>
            <Card style={styles.list}>
              <Choice label="Random" detail="Any of your lines, as White or Black" on={choice === RANDOM} onPress={() => setChoice(RANDOM)} />
              {groups.map((g) => (
                <Choice
                  key={g.key}
                  label={g.group.name}
                  side={g.group.side}
                  on={choice === g.key}
                  onPress={() => setChoice(g.key)}
                />
              ))}
            </Card>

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
                While you are in your lines the opponent plays real moves, as often as{' '}
                {rating >= 2000 ? 'players rated 2000+' : 'Lichess players'} choose them. Once you are out of them, Stockfish
                plays at about this strength. The other sites' ratings are a rough guide.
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
}: {
  game: Game;
  setGame: React.Dispatch<React.SetStateAction<Game | null>>;
  onNew: () => void;
  onAgain: () => void;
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
        const result = resultOf(chess, g.side);
        return { ...g, moves: [...g.moves, { uci: played, san: m.san, fen: chess.fen() }], track, result };
      });
    },
    [rep, lookup, setGame],
  );

  // The opponent's moves.
  useEffect(() => {
    if (over || userTurn) return;
    if (game.track.nodeId === null && engine.status !== 'ready') return;
    const my = ++gen.current;
    setThinking(true);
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
    });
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
      { text: 'Resign', style: 'destructive', onPress: () => setGame((g) => (g ? { ...g, result: 'You resigned' } : g)) },
    ]);

  const last = game.moves[game.moves.length - 1];
  const scales = ratingScales(game.rating);
  const inLines = game.track.nodeId !== null;
  const title = game.opening ?? `Random · ${SIDE_NAMES[game.side]}`;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <LockableScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
        <View style={styles.gameHead}>
          <SideDot side={game.side} />
          <Text style={[type.headline, { flex: 1 }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.vs}>vs ~{scales.lichess}</Text>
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
              ? game.result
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
              : `Out of your lines · Stockfish plays now (${game.track.knew} ${game.track.knew === 1 ? 'move' : 'moves'} from memory)`}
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
              <EventRow key={i} event={e} side={game.side} showActions={over} />
            ))}
          </View>
        ) : null}

        <View style={[styles.section, styles.actions]}>
          {over ? (
            <>
              <Button title="Play again" icon={icons.play} onPress={onAgain} style={{ flex: 1 }} />
              <Button title="Change settings" kind="secondary" onPress={onNew} style={{ flex: 1 }} />
            </>
          ) : (
            <>
              <Button title="Resign" kind="secondary" onPress={resign} style={{ flex: 1 }} />
              <Button title="New game" kind="ghost" onPress={onNew} style={{ flex: 1 }} />
            </>
          )}
        </View>
      </LockableScrollView>
    </SafeAreaView>
  );
}

function EventRow({ event, side, showActions }: { event: SparEvent; side: Side; showActions: boolean }) {
  const ply = event.ply + 1;
  const open = (play?: string) =>
    router.push(`/rep/${SIDE_IDS[side]}?at=${encodeURIComponent(event.nodeId)}${play ? `&play=${play}` : ''}`);
  let text: string;
  let action: { label: string; onPress: () => void } | null = null;
  if (event.kind === 'left') {
    text = `${moveLabel(ply, event.san, true)}: you left your lines. They have ${event.expected.join(' or ')} here.`;
    action = { label: 'Review', onPress: () => open() };
  } else if (event.kind === 'newMove') {
    const often = event.chance ? ` You'd meet it in ${formatOneIn(Math.max(1, Math.round(1 / event.chance)))} games.` : '';
    text = `${moveLabel(ply, event.san, true)}: a move you have not prepared.${often}`;
    action = { label: 'Add an answer', onPress: () => open(event.uci) };
  } else {
    text = ply === 0 ? 'Your lines have no moves yet.' : `After move ${Math.ceil(ply / 2)}: your lines end here. Stockfish took over.`;
  }
  return (
    <Card style={styles.event}>
      <Text style={[type.callout, { flex: 1, color: colors.text }]}>{text}</Text>
      {showActions && action ? (
        <Pressable onPress={action.onPress} hitSlop={6}>
          <Text style={styles.link}>{action.label}</Text>
        </Pressable>
      ) : null}
    </Card>
  );
}

function resultOf(chess: Chess, side: Side): string | undefined {
  if (chess.isCheckmate()) return chess.turn() === side ? 'Checkmate. You lost.' : 'Checkmate. You won!';
  if (chess.isStalemate()) return 'Draw by stalemate.';
  if (chess.isThreefoldRepetition()) return 'Draw by repetition.';
  if (chess.isInsufficientMaterial()) return 'Draw: not enough material to mate.';
  if (chess.isDraw()) return 'Draw by the 50-move rule.';
  return undefined;
}

function Choice({ label, detail, side, on, onPress }: { label: string; detail?: string; side?: Side; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.choice, on && styles.choiceOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
      {side ? <SideDot side={side} /> : <Text style={styles.dice}>🎲</Text>}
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
  event: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  link: { color: colors.accent, fontWeight: '700', fontSize: 13 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
});
