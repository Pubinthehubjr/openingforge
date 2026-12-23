import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBookState } from '../../book/bookStore';
import { Gap } from '../../book/gaps';
import { formatOneIn } from '../../book/bookView';
import { useGaps } from '../../book/useGaps';
import { Icon, icons } from '../../components/ui';
import { SIDE_IDS, SIDE_NAMES, findGroup, openingTitle, parseKey, playedAsBoth } from '../../lib/groups';
import { moveLabel } from '../../lib/repertoire';
import { useRepertoires } from '../../lib/store';
import { colors, radius, space, type } from '../../theme';

/** The opponent moves an opening's lines do not answer yet, most likely first. */
export default function Gaps() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { get, repertoires } = useRepertoires();
  const key = parseKey(id ?? '');
  const rep = key ? get(SIDE_IDS[key.side]) : undefined;
  const group = useMemo(() => (rep && key?.name ? findGroup(rep, key.name) : undefined), [rep, key?.name]);
  const gaps = useGaps(rep, group);
  const book = useBookState();
  const both = useMemo(() => playedAsBoth(repertoires), [repertoires]);
  const title = key?.name ? openingTitle(key.name, key.side, both) : key ? `${SIDE_NAMES[key.side]} lines` : 'Gaps';

  const open = (g: Gap) => {
    const play = g.uci ? `&play=${g.uci}` : '';
    router.push(`/rep/${encodeURIComponent(id ?? '')}?at=${encodeURIComponent(g.nodeId)}${play}`);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: `Gaps: ${title}` }} />
      <FlatList
        data={gaps ?? []}
        keyExtractor={(g) => `${g.nodeId}:${g.uci ?? ''}`}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        ListHeaderComponent={
          <Text style={[type.callout, { marginBottom: space.md }]}>
            {gaps === null
              ? book.kind === 'downloading'
                ? 'The opening book is still downloading. Gaps show once it has finished.'
                : 'Finding gaps needs the opening book. Download it in Settings → Opening book.'
              : gaps.length === 0
                ? 'No gaps: every common reply in these lines has an answer.'
                : 'Moves your opponents play that your lines do not answer yet, most common first. "1 in N" is how often you would meet it, playing your lines. Tap one to add your answer.'}
          </Text>
        }
        renderItem={({ item }) => <GapRow gap={item} onPress={() => open(item)} />}
      />
    </SafeAreaView>
  );
}

function GapRow({ gap, onPress }: { gap: Gap; onPress: () => void }) {
  const last = gap.sans.length - 1;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={styles.line}>
          {gap.sans.map((san, i) => (
            <Text key={i} style={i === last ? styles.lastMove : undefined}>
              {moveLabel(i + 1, san, i === 0)}{' '}
            </Text>
          ))}
        </Text>
        <Text style={styles.kind}>
          {gap.kind === 'reply' ? 'No answer prepared' : 'Your move is missing'} · {formatOneIn(Math.max(1, Math.round(1 / gap.chance)))} games
        </Text>
      </View>
      <Icon name={icons.chevron} size={13} color={colors.faint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: space.xxl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: space.md,
  },
  line: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  lastMove: { color: colors.text, fontWeight: '700' },
  kind: { color: colors.accent, fontSize: 13, fontWeight: '600' },
});
