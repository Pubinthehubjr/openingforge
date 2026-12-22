import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getBook, useBookState } from '../book/bookStore';
import { BookRow, PathStep, Pool, bookView, formatGames, formatOneIn } from '../book/bookView';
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
          <View style={styles.legend}>
            <Text style={[styles.legendText, { flex: 1 }]}>Move · share of games</Text>
            <Text style={[styles.legendText, styles.resultsCol]}>Results</Text>
            {opponentToMove ? <Text style={[styles.legendText, styles.oneInCol]}>You'll meet</Text> : null}
          </View>
          {rows.map((r) => (
            <Row key={r.uci} row={r} known={known?.has(r.uci) ?? false} showOneIn={opponentToMove} onPress={() => onPlay(r.uci)} />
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

function Row({ row, known, showOneIn, onPress }: { row: BookRow; known: boolean; showOneIn: boolean; onPress: () => void }) {
  const pct = Math.round(row.share * 100);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <Text style={[styles.san, known && { color: colors.accent }]} numberOfLines={1}>
        {row.san}
        {known ? ' ✓' : ''}
      </Text>
      <View style={styles.shareCol}>
        <View style={[styles.shareFill, { width: `${Math.max(2, row.share * 100)}%` }]} />
        <Text style={styles.shareText}>{pct < 1 ? '<1' : pct}%</Text>
      </View>
      <View style={[styles.resultsCol, styles.results]}>
        <View style={{ flex: row.white, backgroundColor: colors.white }} />
        <View style={{ flex: row.draws, backgroundColor: colors.muted }} />
        <View style={{ flex: row.black, backgroundColor: colors.black }} />
      </View>
      {showOneIn ? (
        <Text style={[styles.oneIn, styles.oneInCol]} numberOfLines={1}>
          {row.oneIn ? formatOneIn(row.oneIn) : '–'}
        </Text>
      ) : null}
    </Pressable>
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
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendText: { color: colors.faint, fontSize: 11 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 },
  san: { color: colors.text, fontWeight: '700', width: 62, fontSize: 14 },
  shareCol: {
    flex: 1,
    height: 20,
    justifyContent: 'center',
    backgroundColor: colors.cardAlt,
    borderRadius: 4,
    overflow: 'hidden',
  },
  shareFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.accentSoft },
  shareText: { color: colors.text, fontSize: 12, fontWeight: '600', paddingLeft: 6, fontVariant: ['tabular-nums'] },
  resultsCol: { width: 74 },
  results: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row', borderWidth: 1, borderColor: colors.border },
  oneInCol: { width: 66, textAlign: 'right' },
  oneIn: { color: colors.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
});
