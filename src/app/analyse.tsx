import { useIsFocused, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Board, uciToMove } from '../components/Board';
import { EnginePanel } from '../components/EnginePanel';
import { EvalBar } from '../components/EvalBar';
import { LockableScrollView } from '../components/ScrollLock';
import { Button, Icon, IconName, icons } from '../components/ui';
import type { Analysis } from '../engine/EngineProvider';
import { AnalysisLine, fenOf, lineOf, playOn } from '../lib/analysis';
import { MoveInput, moveLabel } from '../lib/repertoire';
import { useTimed } from '../lib/trainingService';
import { colors, space, type } from '../theme';

const EVAL_BAR = 18;

/** A free board with Stockfish, opened from a drill or a punished blunder. Nothing played here is saved. */
export default function Analyse() {
  const { moves, at, side } = useLocalSearchParams<{ moves?: string; at?: string; side?: string }>();
  useTimed('drill');
  const focused = useIsFocused();
  const start = useMemo(() => {
    const ucis = moves ? moves.split(',') : [];
    return lineOf(ucis, at === undefined ? ucis.length : Number(at));
  }, [moves, at]);
  const [line, setLine] = useState<AnalysisLine>(start);
  const [flipped, setFlipped] = useState(false);
  const [engineOn, setEngineOn] = useState(true);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const { width } = useWindowDimensions();
  const boardSize = Math.min(width, 520) - EVAL_BAR;
  const orientation = (side === 'b') !== flipped ? 'b' : 'w';
  const fen = fenOf(line);
  const last = line.cursor > 0 ? line.moves[line.cursor - 1] : null;
  const changed = line.moves.length !== start.moves.length || line.moves.some((m, i) => m.uci !== start.moves[i].uci);

  const play = (move: MoveInput) => setLine((l) => playOn(l, move) ?? l);
  const go = (cursor: number) => setLine((l) => ({ ...l, cursor: Math.max(0, Math.min(cursor, l.moves.length)) }));

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <LockableScrollView contentContainerStyle={{ paddingBottom: space.xl }}>
        <View style={styles.board}>
          <EvalBar score={engineOn ? (analysis?.lines[0] ?? null) : null} width={EVAL_BAR} height={boardSize} orientation={orientation} />
          <Board fen={fen} size={boardSize} orientation={orientation} onMove={play} lastMove={last ? uciToMove(last.uci) : null} />
        </View>
        <View style={styles.controls}>
          <Control icon={icons.first} label="Start of the line" onPress={() => go(0)} disabled={line.cursor === 0} />
          <Control icon={icons.back} label="Back one move" onPress={() => go(line.cursor - 1)} disabled={line.cursor === 0} />
          <Control icon={icons.chevron} label="Forward one move" onPress={() => go(line.cursor + 1)} disabled={line.cursor === line.moves.length} />
          <Control icon={icons.last} label="End of the line" onPress={() => go(line.moves.length)} disabled={line.cursor === line.moves.length} />
          <Control icon={icons.flip} label="Flip the board" onPress={() => setFlipped((f) => !f)} />
        </View>
        <View style={styles.section}>
          <EnginePanel
            fen={fen}
            enabled={engineOn && focused}
            onToggle={() => setEngineOn((v) => !v)}
            onAnalysis={setAnalysis}
            onPlayLine={(uci) => play(uciToMove(uci))}
            hideBar
          />
        </View>
        <Text style={[type.callout, styles.section]}>Play any move for either side, or tap a line to play its first move.</Text>
        <Text style={[styles.section, styles.moves]}>
          {line.moves.map((m, i) => (
            <Text key={i} onPress={() => go(i + 1)} style={i + 1 === line.cursor ? styles.current : i >= line.cursor && { color: colors.faint }}>
              {moveLabel(i + 1, m.san)}{' '}
            </Text>
          ))}
        </Text>
        {changed ? <Button title="Back to where you started" kind="secondary" onPress={() => setLine(start)} style={styles.section} /> : null}
      </LockableScrollView>
    </SafeAreaView>
  );
}

function Control({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} style={[styles.control, disabled && { opacity: 0.35 }]}>
      <Icon name={icon} size={18} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  board: { flexDirection: 'row', justifyContent: 'center' },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: space.sm, marginTop: space.md },
  control: { backgroundColor: colors.card, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 16 },
  section: { marginHorizontal: 12, marginTop: 12 },
  moves: { color: colors.muted, fontSize: 15, lineHeight: 24 },
  current: { color: colors.accent, fontWeight: '700' },
});
