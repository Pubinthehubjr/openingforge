import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Board, uciToMove } from '../../components/Board';
import { Button, Icon, icons } from '../../components/ui';
import { SIDE_IDS, SIDE_NAMES } from '../../lib/groups';
import { Plan, PlannedMove, SIZES, addRecommended, findRecommended, linesOf, planRecommended } from '../../lib/recommended';
import { START_FEN, moveLabel } from '../../lib/repertoire';
import { useRepertoires } from '../../lib/store';
import { useTimed } from '../../lib/trainingService';
import { colors, radius, space, type } from '../../theme';

/** One recommended opening: choose how much of it to learn, look the lines over, and add them. */
export default function Recommended() {
  useTimed('repertoire');
  const { id } = useLocalSearchParams<{ id: string }>();
  const opening = findRecommended(id ?? '');
  const { get, update, loaded } = useRepertoires();
  const rep = opening ? get(SIDE_IDS[opening.side]) : undefined;
  const [size, setSize] = useState(1);
  const [plan, setPlan] = useState<Plan | null>(null);
  /** The line on the board, and how many of its moves are played. */
  const [shown, setShown] = useState<{ line: PlannedMove[]; cursor: number } | null>(null);
  const { width, height } = useWindowDimensions();
  const boardSize = Math.min(width - 2 * space.lg, height * 0.36);
  const startPlies = opening ? opening.start.split(' ').length : 0;

  // Fitting the lines in takes a moment, so let the screen show first.
  useEffect(() => {
    if (!opening || !rep || !loaded) return;
    setPlan(null);
    const timer = setTimeout(() => {
      const p = planRecommended(rep, opening, SIZES[size].min);
      setPlan(p);
      setShown(p.lines[0] ? { line: p.lines[0], cursor: startPlies } : null);
    }, 50);
    return () => clearTimeout(timer);
  }, [opening, rep, loaded, size, startPlies]);

  const counts = useMemo(() => (opening ? SIZES.map((s) => linesOf(opening, s.min).length) : []), [opening]);
  const show = useCallback((line: PlannedMove[]) => setShown({ line, cursor: line.length }), []);

  if (!opening || !rep) {
    return (
      <View style={styles.screen}>
        <Text style={[type.callout, { padding: space.xl }]}>This opening is not available.</Text>
      </View>
    );
  }

  const last = shown && shown.cursor > 0 ? shown.line[shown.cursor - 1] : null;
  const goTo = (cursor: number) => setShown((s) => s && { ...s, cursor: Math.max(0, Math.min(s.line.length, cursor)) });
  const atEnd = !shown || shown.cursor === shown.line.length;

  const add = () => {
    if (!plan) return;
    update(rep.id, (r) => addRecommended(r, plan));
    Alert.alert(`${plan.newLines} ${plan.newLines === 1 ? 'line' : 'lines'} added`, `${opening.name} is ready to train.`);
    router.back();
  };

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: opening.name }} />
      <View style={styles.top}>
        <Board
          fen={last?.fen ?? START_FEN}
          size={boardSize}
          orientation={opening.side}
          lastMove={last ? uciToMove(last.uci) : null}
        />
        <View style={styles.controls}>
          <Step icon={icons.first} label="Start of the line" disabled={!shown || shown.cursor === 0} onPress={() => goTo(0)} />
          <Step icon={icons.back} label="Back one move" disabled={!shown || shown.cursor === 0} onPress={() => goTo(shown!.cursor - 1)} />
          <Step icon={icons.chevron} label="Forward one move" disabled={atEnd} onPress={() => goTo(shown!.cursor + 1)} />
          <Step icon={icons.last} label="End of the line" disabled={atEnd} onPress={() => goTo(shown!.line.length)} />
        </View>
        <View style={styles.sizes}>
          {SIZES.map((s, i) => (
            <Pressable
              key={s.name}
              accessibilityRole="button"
              accessibilityState={{ selected: i === size }}
              onPress={() => setSize(i)}
              style={[styles.size, i === size && styles.sizeOn]}
            >
              <Text style={[styles.sizeName, i === size && { color: colors.accent }]}>{s.name}</Text>
              <Text style={styles.sizeCount}>{counts[i]} lines</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {plan ? (
        <FlatList
          data={plan.lines}
          keyExtractor={(_, i) => String(i)}
          extraData={shown}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            plan.kept > 0 ? (
              <Text style={[type.callout, { marginBottom: space.sm }]}>
                Your own moves stay: some lines stop where you already play something else.
              </Text>
            ) : undefined
          }
          renderItem={({ item }) => <LineRow line={item} from={startPlies} open={item === shown?.line} onPress={show} />}
        />
      ) : (
        <View style={styles.busy}>
          <ActivityIndicator color={colors.accent} />
        </View>
      )}
      <View style={styles.bottom}>
        <Button
          title={
            !plan ? 'Add' : plan.newLines === 0 ? 'Already added' : `Add ${plan.newLines} ${SIDE_NAMES[opening.side]} ${plan.newLines === 1 ? 'line' : 'lines'}`
          }
          disabled={!plan || plan.newLines === 0}
          onPress={add}
        />
      </View>
    </SafeAreaView>
  );
}

const LineRow = React.memo(function LineRow({ line, from, open, onPress }: {
  line: PlannedMove[];
  from: number;
  open: boolean;
  onPress: (line: PlannedMove[]) => void;
}) {
  const saved = line.every((m) => m.savedId);
  // Keeps each move number on the same row as its move.
  const text = line
    .slice(from)
    .map((m, i) => moveLabel(from + i + 1, m.san, i === 0).replace(' ', '\u00a0'))
    .join(' ');
  return (
    <Pressable accessibilityRole="button" onPress={() => onPress(line)} style={[styles.row, open && styles.rowOpen]}>
      <Text style={[styles.moves, saved && { color: colors.muted }]}>{text}</Text>
      {saved ? <Icon name={icons.check} size={16} color={colors.accent} /> : null}
    </Pressable>
  );
});

function Step({ icon, label, disabled, onPress }: {
  icon: (typeof icons)[keyof typeof icons];
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.step, disabled && { opacity: 0.35 }]}
    >
      <Icon name={icon} size={16} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { alignItems: 'center', paddingHorizontal: space.lg, gap: space.sm, paddingBottom: space.sm },
  controls: { flexDirection: 'row', gap: space.sm },
  step: { flex: 1, alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.sm, paddingVertical: space.sm },
  sizes: { flexDirection: 'row', gap: space.sm },
  size: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.card,
  },
  sizeOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  sizeName: { color: colors.text, fontSize: 15, fontWeight: '700' },
  sizeCount: { color: colors.muted, fontSize: 12 },
  list: { paddingHorizontal: space.lg, paddingBottom: space.md },
  busy: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm, borderRadius: radius.sm },
  rowOpen: { backgroundColor: colors.cardAlt },
  moves: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 20 },
  bottom: { paddingHorizontal: space.lg, paddingVertical: space.sm },
});
