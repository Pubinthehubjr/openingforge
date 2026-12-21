import { router } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Side, createRepertoire } from '../lib/repertoire';
import { useRepertoires } from '../lib/store';
import { colors, radius, space, type } from '../theme';
import { Button, SideDot } from './ui';

/** Asks for a name and a side, creates the repertoire and opens it in the editor. */
export function NewRepertoireSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { upsert } = useRepertoires();
  const [name, setName] = useState('');
  const [side, setSide] = useState<Side>('w');

  const create = () => {
    const rep = createRepertoire(name.trim() || (side === 'w' ? 'White repertoire' : 'Black repertoire'), side);
    upsert(rep);
    setName('');
    onClose();
    router.push(`/rep/${rep.id}`);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <Text style={type.title}>New repertoire</Text>
          <TextInput
            placeholder="Name, e.g. Italian Game"
            placeholderTextColor={colors.faint}
            value={name}
            onChangeText={setName}
            style={styles.input}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={create}
          />
          <Text style={type.caption}>I play</Text>
          <View style={styles.segment}>
            {(['w', 'b'] as Side[]).map((s) => (
              <Pressable
                key={s}
                accessibilityRole="button"
                accessibilityState={{ selected: side === s }}
                style={[styles.segmentItem, side === s && styles.segmentOn]}
                onPress={() => setSide(s)}
              >
                <SideDot side={s} />
                <Text style={[type.headline, side !== s && { color: colors.muted }]}>{s === 'w' ? 'White' : 'Black'}</Text>
              </Pressable>
            ))}
          </View>
          <Button title="Create and add moves" onPress={create} style={{ marginTop: space.sm }} />
          <Button title="Cancel" kind="ghost" onPress={onClose} />
        </View>
      </KeyboardAvoidingView>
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
  input: {
    backgroundColor: colors.bg,
    color: colors.text,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    fontSize: 17,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  segment: { flexDirection: 'row', gap: space.sm },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: 14,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  segmentOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
});
