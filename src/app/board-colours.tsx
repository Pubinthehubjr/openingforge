import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Board } from '../components/Board';
import { Icon, icons } from '../components/ui';
import { BOARD_THEMES, BoardTheme } from '../lib/boardThemes';
import { setPreferences, useBoardTheme } from '../lib/preferences';
import { colors, radius, space, type } from '../theme';

/** The Italian Game, with White's last move marked. */
const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
const LAST = { from: 'f1', to: 'c4' };

export default function BoardColours() {
  const current = useBoardTheme();
  const { width } = useWindowDimensions();
  const card = (Math.min(width, 520) - 2 * space.lg - space.md) / 2;
  const row = ({ item }: { item: BoardTheme }) => {
    const on = item.id === current.id;
    return (
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        accessibilityLabel={item.name}
        onPress={() => setPreferences({ board: item.id })}
        style={[styles.card, { width: card }, on && styles.on]}
      >
        <View style={styles.board} pointerEvents="none">
          <Board fen={FEN} size={card - 2 * space.sm - 4} lastMove={LAST} coordinates={false} theme={item} />
        </View>
        <View style={styles.label}>
          <Text style={[type.headline, { flex: 1 }]}>{item.name}</Text>
          {on ? <Icon name={icons.check} size={18} color={colors.accent} /> : null}
        </View>
      </Pressable>
    );
  };
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <FlatList
        data={BOARD_THEMES}
        keyExtractor={(t) => t.id}
        numColumns={2}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={styles.content}
        renderItem={row}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.page, gap: space.md },
  card: { padding: space.sm, gap: space.sm, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 2, borderColor: colors.card },
  on: { borderColor: colors.accent },
  board: { borderRadius: radius.sm, overflow: 'hidden' },
  label: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xs },
});
