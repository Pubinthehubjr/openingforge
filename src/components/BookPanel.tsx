import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getBook, useBookState } from '../book/bookStore';
import { BookRow, PathStep, Pool, bookView, formatGames, formatOneIn, scoreFor, scoreTone } from '../book/bookView';
import { colors, radius } from '../theme';

interface Props {
  /** The line from the start position to the board position. */
  path: PathStep[];
  /** The side the repertoire is for. */
  userSide: 'w' | 'b';
  /** Moves already in the repertoire from this position, marked with a tick. */
  known?: ReadonlySet<string>;
  /** Plays a move when its row is tapped. */
  onPlay: (uci: string) => void;
}

const SHOWN = 6;

/** The moves people play in the board position, from the downloaded opening book. */
export function BookPanel({ path, userSide, known, onPlay }: Props) {
  const state = useBookState();
  const [pool, setPool] = useState<Pool>('all');
  const [showAll, setShowAll] = useState(false);

  const key = path.map((s) => s.fen + (s.uci ?? '')).join('|');
  const book = state.kind === 'ready' ? getBook() : null;
  const view = useMemo(
    () => (book ? bookView((fen) => book.movesFromFen(fen), path, userSide, pool) : null),
    // `key` stands for `path`, which is a new array on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [book, key, userSide, pool],
  );

  const opponentToMove = path[path.length - 1].fen.split(' ')[1] !== userSide;
  const rows = view ? (showAll ? view.rows : view.rows.slice(0, SHOWN)) : [];

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={styles.title}>Most played</Text>
        {view ? <Text style={styles.sub}>{formatGames(view.games)} games</Text> : null}
        <View style={{ flex: 1 }} />
        {state.kind === 'ready' ? (
          <View style={styles.segment}>
            <Seg label="All" on={pool === 'all'} onPress={() => setPool('all')} />
            <Seg label="2000+" on={pool === 'strong'} onPress={() => setPool('strong')} />
          </View>
        ) : null}
      </View>

      {state.kind === 'loading' ? (
        <Text style={styles.muted}>Opening the book…</Text>
      ) : state.kind === 'downloading' ? (
        <Text style={styles.muted}>
          Downloading the opening book… {Math.floor((100 * state.written) / Math.max(1, state.total))}%
        </Text>
      ) : state.kind === 'none' ? (
        <Pressable onPress={() => router.push('/book')}>
          <Text style={styles.muted}>
            See the moves people actually play here.{' '}
            <Text style={styles.link}>Download the opening book</Text>
          </Text>
        </Pressable>
      ) : !view ? (
        <Text style={styles.muted}>
          This position is not in the book: fewer than {state.info.minGames} games reached it.
        </Text>
      ) : view.rows.length === 0 ? (
        <Text style={styles.muted}>No games by 2000+ players reached this position.</Text>
      ) : (
        <>
          <Text style={styles.legendText}>
            Score is your wins plus half the draws. Bars show White wins, draws and Black wins.
          </Text>
          {rows.map((r) => (
            <Row key={r.uci} row={r} known={known?.has(r.uci) ?? false} showOneIn={opponentToMove} side={userSide} onPress={() => onPlay(r.uci)} />
          ))}
          {view.rows.length > SHOWN ? (
            <Pressable onPress={() => setShowAll((v) => !v)} hitSlop={6}>
              <Text style={styles.link}>{showAll ? 'Show fewer' : `Show all ${view.rows.length} moves`}</Text>
            </Pressable>
          ) : null}
        </>
      )}
    </View>
  );
}

const TONES = { good: colors.good, even: colors.muted, bad: colors.bad };

function Row({ row, known, showOneIn, side, onPress }: {
  row: BookRow;
  known: boolean;
  showOneIn: boolean;
  side: 'w' | 'b';
  onPress: () => void;
}) {
  const pct = Math.round(row.share * 100);
  const score = scoreFor(row, side);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <View style={styles.rowHead}>
        <Text style={[styles.san, known && { color: colors.accent }]} numberOfLines={1}>
          {row.san}
          {known ? ' ✓' : ''}
        </Text>
        <Text style={styles.share} numberOfLines={1}>
          {pct < 1 ? '<1' : pct}% of games{showOneIn && row.oneIn ? ` · you'll meet ${formatOneIn(row.oneIn)}` : ''}
        </Text>
        <Text style={[styles.score, { color: TONES[scoreTone(score, row.games)] }]}>Score {Math.round(score * 100)}%</Text>
      </View>
      <View style={styles.results}>
        <Part share={row.white} background={colors.white} color={colors.black} />
        <Part share={row.draws} background={colors.muted} color={colors.black} />
        <Part share={row.black} background="#3A3F46" color={colors.white} />
      </View>
    </Pressable>
  );
}

/** One result's part of the bar, with its percentage if there is room. */
function Part({ share, background, color }: { share: number; background: string; color: string }) {
  return (
    <View style={[styles.part, { flex: share, backgroundColor: background }]}>
      {share >= 0.1 ? (
        <Text style={[styles.partText, { color }]} numberOfLines={1} allowFontScaling={false}>
          {Math.round(share * 100)}%
        </Text>
      ) : null}
    </View>
  );
}

function Seg({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.seg, on && styles.segOn]} hitSlop={4}>
      <Text style={[styles.segText, on && { color: colors.onAccent }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.card, borderRadius: 10, padding: 10, gap: 6 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: colors.text, fontWeight: '700' },
  sub: { color: colors.muted, fontSize: 12 },
  segment: { flexDirection: 'row', backgroundColor: colors.cardAlt, borderRadius: radius.pill, padding: 2 },
  seg: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill },
  segOn: { backgroundColor: colors.accent },
  segText: { color: colors.text, fontWeight: '600', fontSize: 12 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  link: { color: colors.accent, fontWeight: '600', fontSize: 13 },
  legendText: { color: colors.faint, fontSize: 11 },
  row: { gap: 5, paddingVertical: 5 },
  rowHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  san: { color: colors.text, fontWeight: '700', minWidth: 48, fontSize: 15 },
  share: { flex: 1, color: colors.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  score: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  results: { height: 18, borderRadius: 4, overflow: 'hidden', flexDirection: 'row' },
  part: { alignItems: 'center', justifyContent: 'center' },
  partText: { fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
