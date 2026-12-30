import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { copyText } from '../lib/clipboard';
import { colors, space } from '../theme';
import { Icon, icons } from './ui';

/** A small button that copies a finished game. */
export function CopyPgn({ pgn }: { pgn: () => string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copied ? 'PGN copied' : 'Copy PGN'}
      hitSlop={6}
      onPress={() => {
        if (!copyText(pgn())) return;
        void Haptics.selectionAsync();
        setCopied(true);
      }}
      style={({ pressed }) => [styles.button, pressed && { opacity: 0.6 }]}
    >
      <Icon name={copied ? icons.tick : icons.copy} size={14} color={copied ? colors.accent : colors.muted} />
      <Text style={[styles.text, copied && { color: colors.accent }]}>{copied ? 'Copied' : 'Copy PGN'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 6, paddingVertical: space.sm, paddingHorizontal: space.md },
  text: { color: colors.muted, fontSize: 14, fontWeight: '600' },
});
