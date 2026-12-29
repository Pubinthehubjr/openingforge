import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBookState } from '../../book/bookStore';
import { Gap } from '../../book/gaps';
import { formatOneIn } from '../../book/bookView';
import { fillGap, sanAt } from '../../book/fillGap';
import { AHEAD, GapAnswer, useGapAnswers } from '../../book/useGapAnswers';
import { useGaps } from '../../book/useGaps';
import { Icon, icons } from '../../components/ui';
import { SIDE_IDS, SIDE_NAMES, findGroup, openingTitle, parseKey, playedAsBoth } from '../../lib/groups';
import { deleteNode, moveLabel } from '../../lib/repertoire';
import { useRepertoires } from '../../lib/store';
import { useTimed } from '../../lib/trainingService';
import { colors, radius, space, type } from '../../theme';

/** The opponent moves an opening's lines do not answer yet, most likely first. */
export default function Gaps() {
  useTimed('repertoire');
  const { id } = useLocalSearchParams<{ id: string }>();
  const { get, update, repertoires } = useRepertoires();
  const key = parseKey(id ?? '');
  const rep = key ? get(SIDE_IDS[key.side]) : undefined;
  const group = useMemo(() => (rep && key?.name ? findGroup(rep, key.name) : undefined), [rep, key?.name]);
  const gaps = useGaps(rep, group);
  const { answer, working } = useGapAnswers(rep, gaps);
  const [filled, setFilled] = useState<{ text: string; nodeId: string } | null>(null);
  const book = useBookState();
  const both = useMemo(() => playedAsBoth(repertoires), [repertoires]);
  const title = key?.name ? openingTitle(key.name, key.side, both) : key ? `${SIDE_NAMES[key.side]} lines` : 'Gaps';

  const open = (g: Gap) => {
    const play = g.uci ? `&play=${g.uci}` : '';
    router.push(`/rep/${encodeURIComponent(id ?? '')}?at=${encodeURIComponent(g.nodeId)}${play}`);
  };

  const fill = (g: Gap, uci: string, move: string) => {
    const res = rep && fillGap(rep, g, uci);
    if (!res) return;
    update(rep.id, () => res.rep);
    setFilled({ text: move, nodeId: res.added });
  };
  const undo = () => {
    if (rep && filled && rep.nodes[filled.nodeId]) update(rep.id, (r) => deleteNode(r, filled.nodeId));
    setFilled(null);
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
                : 'Moves your opponents play that your lines do not answer yet, most common first. Add the suggested move, or tap a gap to choose your own.'}
          </Text>
        }
        renderItem={({ item, index }) => (
          <GapRow gap={item} answer={answer(item)} waiting={working && index < AHEAD} onPress={() => open(item)} onAdd={fill} />
        )}
      />
      {filled ? (
        <View style={styles.filled}>
          <Text style={[type.body, { flex: 1 }]}>Added {filled.text}</Text>
          <Pressable accessibilityRole="button" onPress={undo} hitSlop={12}>
            <Text style={styles.undo}>Undo</Text>
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function GapRow({ gap, answer, waiting, onPress, onAdd }: {
  gap: Gap;
  answer: GapAnswer;
  waiting: boolean;
  onPress: () => void;
  onAdd: (gap: Gap, uci: string, move: string) => void;
}) {
  const last = gap.sans.length - 1;
  const { uci } = answer;
  const move = uci ? moveLabel(gap.sans.length + 1, sanAt(answer.fen, uci), true) : '';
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
        {uci ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => onAdd(gap, uci, move)}
            hitSlop={6}
            style={({ pressed }) => [styles.add, pressed && { opacity: 0.7 }]}
          >
            <Icon name={icons.add} size={13} color={colors.accent} />
            <Text style={styles.addText}>Add {move}</Text>
          </Pressable>
        ) : uci === undefined && waiting ? (
          <Text style={type.callout}>Finding a move…</Text>
        ) : null}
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
  kind: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    marginTop: space.xs,
    paddingVertical: 8,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
  },
  addText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  filled: {
    flexDirection: 'row',
    alignItems: 'center',
    margin: space.md,
    padding: space.lg,
    borderRadius: radius.md,
    backgroundColor: colors.cardAlt,
  },
  undo: { color: colors.accent, fontSize: 15, fontWeight: '700' },
});
