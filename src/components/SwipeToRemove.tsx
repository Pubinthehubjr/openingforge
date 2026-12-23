import * as Haptics from 'expo-haptics';
import React, { useMemo, useRef } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../theme';

/** How far left (in points) a card must be pulled for letting go to count. */
const FAR_ENOUGH = 90;

/**
 * A card that can be swiped left to remove it. Letting go far enough along calls `onRemove`, which should
 * ask first; the card slides back either way. Up and down movement still scrolls the list.
 */
export function SwipeToRemove({ label, onRemove, children }: { label: string; onRemove: () => void; children: React.ReactNode }) {
  const x = useRef(new Animated.Value(0)).current;
  const remove = useRef(onRemove);
  remove.current = onRemove;

  const pan = useMemo(() => {
    const back = () => Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
    let past = false;
    return PanResponder.create({
      // Taken before the card's own buttons see it, but only for a clearly sideways, leftward drag.
      onMoveShouldSetPanResponderCapture: (_e, g) => g.dx < -10 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        past = false;
      },
      onPanResponderMove: (_e, g) => {
        x.setValue(Math.min(0, g.dx));
        const now = g.dx < -FAR_ENOUGH;
        if (now && !past) void Haptics.selectionAsync();
        past = now;
      },
      onPanResponderRelease: (_e, g) => {
        back();
        if (g.dx < -FAR_ENOUGH) remove.current();
      },
      onPanResponderTerminate: back,
    });
  }, [x]);

  return (
    <View accessibilityActions={[{ name: 'delete', label }]} onAccessibilityAction={() => onRemove()}>
      <Animated.View
        style={[styles.behind, { opacity: x.interpolate({ inputRange: [-20, 0], outputRange: [1, 0], extrapolate: 'clamp' }) }]}
        pointerEvents="none"
      >
        <Text style={styles.text}>Remove</Text>
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: x }] }} {...pan.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  behind: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.bad,
    borderRadius: radius.lg,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: space.lg,
  },
  text: { color: colors.white, fontWeight: '700', fontSize: 15 },
});
