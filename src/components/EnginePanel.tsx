import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Analysis, formatEval, useEngine } from '../engine/EngineProvider';
import { colors, radius } from '../theme';

interface Props {
  fen: string;
  enabled: boolean;
  onToggle: () => void;
  /** Reports the latest analysis, for the evaluation bar beside the board. */
  onAnalysis?: (a: Analysis | null) => void;
  /** Plays the first move of a line when tapped. */
  onPlayLine?: (uci: string) => void;
  /** Leaves out the evaluation bar, for screens that show an EvalBar beside the board. */
  hideBar?: boolean;
}

/** Live Stockfish evaluation of the current position, with the top lines. */
export function EnginePanel({ fen, enabled, onToggle, onAnalysis, onPlayLine, hideBar }: Props) {
  const engine = useEngine();
  const [analysis, setAnalysis] = useState<Analysis | null>(null);

  useEffect(() => {
    setAnalysis(null);
    onAnalysis?.(null);
    if (!enabled || engine.status !== 'ready') return;
    engine.analyze(fen, (a) => {
      setAnalysis(a);
      onAnalysis?.(a);
    });
    return () => engine.stop();
    // onAnalysis is a callback from the parent, it does not need to restart the search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, enabled, engine.status, engine.analyze, engine.stop]);

  const top = analysis?.lines[0];
  const whiteShare = evalToShare(top?.cp, top?.mate);

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={styles.title}>Stockfish 19</Text>
        {enabled && analysis ? (
          <Text style={styles.depth}>
            depth {analysis.depth}
            {analysis.done ? '' : '…'}
          </Text>
        ) : null}
        <View style={{ flex: 1 }} />
        <Pressable onPress={onToggle} style={[styles.toggle, enabled && styles.toggleOn]}>
          <Text style={[styles.toggleText, enabled && { color: colors.accent }]}>{enabled ? 'On' : 'Off'}</Text>
        </Pressable>
      </View>
      {!enabled ? null : engine.status === 'loading' ? (
        <Text style={styles.muted}>Starting engine…</Text>
      ) : engine.status === 'error' ? (
        <Text style={[styles.muted, { color: colors.bad }]}>Engine could not start: {engine.error}</Text>
      ) : analysis && analysis.lines.length === 0 && analysis.done ? (
        <Text style={styles.muted}>Game over in this position.</Text>
      ) : (
        <>
          {hideBar ? null : (
            <View style={styles.bar}>
              <View style={[styles.barWhite, { flex: whiteShare }]} />
              <View style={{ flex: 1 - whiteShare }} />
            </View>
          )}
          {(analysis?.lines ?? []).map((l) => (
            <Pressable
              key={l.multipv}
              onPress={() => l.pvUci[0] && onPlayLine?.(l.pvUci[0])}
              style={styles.line}
            >
              <Text style={styles.eval}>{formatEval(l)}</Text>
              <Text style={styles.pv} numberOfLines={1}>
                {l.pvSan.join(' ')}
              </Text>
            </Pressable>
          ))}
          {!analysis ? <Text style={styles.muted}>Thinking…</Text> : null}
        </>
      )}
    </View>
  );
}

/** Maps an eval to the share of the bar that is White's, between 0.03 and 0.97. */
function evalToShare(cp?: number, mate?: number): number {
  if (mate !== undefined) return mate > 0 ? 0.97 : 0.03;
  if (cp === undefined) return 0.5;
  const s = 1 / (1 + Math.exp(-cp / 250));
  return Math.min(0.97, Math.max(0.03, s));
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: colors.text, fontWeight: '700' },
  depth: { color: colors.muted, fontSize: 12 },
  toggle: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, backgroundColor: colors.cardAlt },
  toggleOn: { backgroundColor: colors.accentSoft },
  toggleText: { color: colors.text, fontWeight: '600', fontSize: 12 },
  muted: { color: colors.muted, fontSize: 13 },
  bar: { height: 6, borderRadius: 3, backgroundColor: '#000', flexDirection: 'row', overflow: 'hidden' },
  barWhite: { backgroundColor: '#fff' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  eval: { color: colors.text, fontWeight: '700', width: 54, fontVariant: ['tabular-nums'] },
  pv: { color: colors.muted, flex: 1 },
});
