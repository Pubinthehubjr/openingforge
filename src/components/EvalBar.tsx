import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import type { EngineLine } from '../engine/EngineProvider';
import { colors } from '../theme';

type Score = Pick<EngineLine, 'cp' | 'mate'>;

/** The share of the bar that is White's, between 0.03 and 0.97. */
function whiteShare({ cp, mate }: Score): number {
  if (mate !== undefined) return mate > 0 ? 0.97 : 0.03;
  return Math.min(0.97, Math.max(0.03, 1 / (1 + Math.exp(-(cp ?? 0) / 250))));
}

/** "0.4" or "M3", without a sign: the number sits at the end of the side that is better. */
function shortEval({ cp, mate }: Score): string {
  if (mate !== undefined) return mate === 0 ? '#' : `M${Math.abs(mate)}`;
  const pawns = Math.abs(cp ?? 0) / 100;
  return pawns >= 10 ? String(Math.round(pawns)) : pawns.toFixed(1);
}

/** Stockfish's evaluation as a bar beside the board, with the player's own side at the bottom. */
export function EvalBar({ score, height, width, orientation }: {
  /** From White's point of view. Null while there is no evaluation, such as with the engine off. */
  score: Score | null;
  height: number;
  width: number;
  orientation: 'w' | 'b';
}) {
  const share = score ? whiteShare(score) : 0.5;
  const white = useRef(new Animated.Value(share)).current;
  useEffect(() => {
    const move = Animated.timing(white, { toValue: share, duration: 250, useNativeDriver: false });
    move.start();
    return () => move.stop();
  }, [share, white]);

  const whiteBetter = share >= 0.5;
  const labelAtBottom = whiteBetter === (orientation === 'w');
  return (
    <View
      accessible
      accessibilityLabel={score ? `Stockfish: ${whiteBetter ? 'White' : 'Black'} is better by ${shortEval(score)}` : 'No evaluation'}
      style={[styles.bar, { width, height }, !score && { opacity: 0.35 }]}
    >
      <Animated.View
        style={[
          styles.white,
          orientation === 'w' ? { bottom: 0 } : { top: 0 },
          { height: white.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) },
        ]}
      />
      {score ? (
        <Text
          numberOfLines={1}
          allowFontScaling={false}
          style={[styles.label, labelAtBottom ? { bottom: 3 } : { top: 3 }, { color: whiteBetter ? colors.black : colors.white }]}
        >
          {shortEval(score)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: '#3A3F46', overflow: 'hidden' },
  white: { position: 'absolute', left: 0, right: 0, backgroundColor: colors.white },
  label: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 9, fontWeight: '700' },
});
