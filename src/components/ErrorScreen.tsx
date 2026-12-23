import type { ErrorBoundaryProps } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { colors, space, type } from '../theme';
import { VERSION_LABEL } from '../version';
import { Button } from './ui';

/** Shown in place of the app when a screen breaks. The details are for a screenshot sent to the developer. */
export function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={styles.content}>
      <Text style={type.title}>Something went wrong</Text>
      <Text style={type.body}>Your saved lines are safe on this phone.</Text>
      <Button title="Try again" onPress={() => void retry()} />
      <Text style={type.callout} selectable>
        If it keeps happening, send a screenshot of this page to whoever gave you the app.
        {'\n\n'}
        {VERSION_LABEL}
        {'\n'}
        {String(error?.message ?? error).slice(0, 300)}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', padding: space.xl, gap: space.lg },
});
