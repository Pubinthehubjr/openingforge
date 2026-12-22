import { router } from 'expo-router';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { groupKey } from '../lib/groups';
import { Side } from '../lib/repertoire';
import { colors, radius, space, type } from '../theme';
import { Button, SideDot } from './ui';

/** Asks which side the new line is for, then opens the editor at the start position. */
export function AddLineSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const start = (side: Side) => {
    onClose();
    router.push(`/rep/${encodeURIComponent(groupKey(side))}`);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <Text style={type.title}>Add a line</Text>
          <Text style={type.callout}>
            Play the moves from the start and save. OpeningForge names the opening and files the line under it for you.
          </Text>
          <Text style={type.caption}>I play</Text>
          <View style={styles.segment}>
            {(['w', 'b'] as Side[]).map((s) => (
              <Pressable
                key={s}
                accessibilityRole="button"
                style={({ pressed }) => [styles.segmentItem, pressed && styles.segmentOn]}
                onPress={() => start(s)}
              >
                <SideDot side={s} />
                <Text style={type.headline}>{s === 'w' ? 'White' : 'Black'}</Text>
              </Pressable>
            ))}
          </View>
          <Button title="Cancel" kind="ghost" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.xl,
    paddingBottom: space.xxl,
    gap: space.md,
  },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: space.xs },
  segment: { flexDirection: 'row', gap: space.sm },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: 18,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  segmentOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
});
