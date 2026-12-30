import { Chess } from 'chess.js';
import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SIDE_NAMES } from '../lib/groups';
import { RECOMMENDED, RecommendedOpening } from '../lib/recommended';
import { radius, space, type } from '../theme';
import { Board } from './Board';
import { Card, SectionLabel, SideDot } from './ui';

const PREVIEW = 128;

/** A row of openings that can be added whole, those for one colour first. */
export function RecommendedOpenings({ first }: { first: 'w' | 'b' }) {
  const openings = useMemo(() => [...RECOMMENDED].sort((a, b) => Number(b.side === first) - Number(a.side === first)), [first]);
  return (
    <View>
      <SectionLabel>Recommended openings</SectionLabel>
      <FlatList
        horizontal
        data={openings}
        keyExtractor={(o) => o.id}
        renderItem={({ item }) => <OpeningCard opening={item} />}
        ItemSeparatorComponent={() => <View style={{ width: space.md }} />}
        showsHorizontalScrollIndicator={false}
        initialNumToRender={3}
        windowSize={3}
        style={styles.row}
        contentContainerStyle={{ paddingHorizontal: space.page }}
      />
    </View>
  );
}

const OpeningCard = React.memo(function OpeningCard({ opening }: { opening: RecommendedOpening }) {
  return (
    <Card onPress={() => router.push(`/recommended/${opening.id}`)} style={styles.card}>
      <View style={styles.board} pointerEvents="none">
        <Board fen={fenOf(opening)} size={PREVIEW} orientation={opening.side} coordinates={false} />
      </View>
      <Text style={styles.name} numberOfLines={2}>
        {opening.name}
      </Text>
      <View style={styles.side}>
        <SideDot side={opening.side} size={10} />
        <Text style={type.callout}>{SIDE_NAMES[opening.side]}</Text>
      </View>
    </Card>
  );
});

/** The position that shows the opening best: after its own moves. */
function fenOf(o: RecommendedOpening): string {
  const chess = new Chess();
  for (const uci of (o.core[0] ?? o.start).split(' ')) chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
  return chess.fen();
}

const styles = StyleSheet.create({
  // Reaches the edges of the screen, past the page's own margins.
  row: { marginHorizontal: -space.page },
  card: { width: PREVIEW + 2 * space.md, padding: space.md, gap: 6 },
  board: { width: PREVIEW, height: PREVIEW, borderRadius: radius.sm, overflow: 'hidden' },
  name: { ...type.body, fontWeight: '600', lineHeight: 19, minHeight: 38 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
