import { router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { cancelDownload, downloadBook, refreshBook, useBookState } from '../book/bookStore';
import type { HelpPage } from '../lib/help';
import { colors, space, type } from '../theme';
import { Button, Card, ProgressBar, ScreenTitle, icons } from './ui';

const mb = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;

/** Downloads the opening book, which the app needs before anything else. Says how big it is first. */
export function GetBookCard() {
  const s = useBookState();
  if (s.kind === 'ready') return null;
  return (
    <Card style={styles.card}>
      <Text style={type.title}>{s.kind === 'downloading' ? 'Downloading the opening book' : 'Download the opening book to get started'}</Text>
      {s.kind === 'downloading' ? (
        <>
          <ProgressBar value={s.total ? s.written / s.total : 0} />
          <Text style={type.callout}>
            {mb(s.written)} of {mb(s.total)}. Keep the app open.
          </Text>
          <Button title="Cancel" kind="secondary" onPress={cancelDownload} />
        </>
      ) : s.kind === 'none' && s.manifest ? (
        <>
          <Text style={type.callout}>It's {mb(s.manifest.bytes)}, so Wi-Fi is best.</Text>
          {s.error ? <Text style={styles.error}>{s.error}</Text> : null}
          <Button
            title={s.error ? 'Try again' : `Download (${mb(s.manifest.bytes)})`}
            icon={s.error ? undefined : icons.download}
            onPress={() => void downloadBook()}
          />
        </>
      ) : s.kind === 'none' && s.error ? (
        <>
          <Text style={styles.error}>{s.error}</Text>
          <Button title="Try again" onPress={refreshBook} />
        </>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}
    </Card>
  );
}

/** Home's way to Settings, which has the licences, so it is there before the book is too. */
export const settingsAction = { icon: icons.settings, label: 'Settings', onPress: () => router.push('/settings'), quiet: true };

const PAGES: Record<string, HelpPage> = { Home: 'index', Drill: 'train', Repertoires: 'repertoires', Play: 'spar', Progress: 'progress' };

/** A tab that shows only the download card, under its title, until the opening book is on the phone. */
export function withBook(title: string, Screen: React.ComponentType): React.ComponentType {
  return function BookGate() {
    const { kind } = useBookState();
    if (kind === 'ready') return <Screen />;
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenTitle title={title} help={PAGES[title]} action={title === 'Home' ? settingsAction : undefined} />
          <GetBookCard />
        </ScrollView>
      </SafeAreaView>
    );
  };
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.page, paddingTop: space.sm, paddingBottom: space.xxl },
  card: { gap: space.md, padding: space.xl },
  error: { ...type.callout, color: colors.bad },
});
