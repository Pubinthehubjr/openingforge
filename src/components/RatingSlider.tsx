import * as Haptics from 'expo-haptics';
import React, { useRef, useState } from 'react';
import { GestureResponderEvent, StyleSheet, View } from 'react-native';
import { colors } from '../theme';

interface Props {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  accessibilityLabel: string;
  /** What a screen reader says for the value, if not the number itself. */
  valueText?: string;
}

const THUMB = 28;

/** A slider snapping to `step`: drag or tap along the track. */
export function RatingSlider({ value, min, max, step, onChange, accessibilityLabel, valueText }: Props) {
  const [width, setWidth] = useState(0);
  const last = useRef(value);

  const fraction = (value - min) / (max - min);
  const set = (e: GestureResponderEvent) => {
    if (width <= 0) return;
    const x = Math.min(Math.max(e.nativeEvent.locationX - THUMB / 2, 0), width - THUMB);
    const raw = min + (x / (width - THUMB)) * (max - min);
    const next = Math.min(max, Math.max(min, Math.round(raw / step) * step));
    if (next !== last.current) {
      last.current = next;
      void Haptics.selectionAsync();
      onChange(next);
    }
  };

  return (
    <View
      style={styles.wrap}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={set}
      onResponderMove={set}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min, max, now: value, text: valueText }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const next = e.nativeEvent.actionName === 'increment' ? Math.min(max, value + step) : Math.max(min, value - step);
        last.current = next;
        onChange(next);
      }}
    >
      <View style={styles.track} pointerEvents="none">
        <View style={[styles.fill, { width: `${fraction * 100}%` }]} />
      </View>
      {width > 0 ? (
        <View pointerEvents="none" style={[styles.thumb, { left: fraction * (width - THUMB) }]} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 44, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.cardAlt, overflow: 'hidden', marginHorizontal: THUMB / 2 },
  fill: { height: 6, backgroundColor: colors.accent },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: colors.white,
    borderWidth: 3,
    borderColor: colors.accent,
  },
});
