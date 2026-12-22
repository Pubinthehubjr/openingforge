import Constants from 'expo-constants';
import { router } from 'expo-router';
import React from 'react';
import { Linking, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ListGroup, ListRow, ScreenTitle, SectionLabel, icons } from '../../components/ui';
import { BookState, useBookState } from '../../book/bookStore';
import { useRepertoires } from '../../lib/store';
import { colors, space, type } from '../../theme';

const SOURCE_URL: string = Constants.expoConfig?.extra?.sourceCodeUrl ?? '';
const VERSION = Constants.expoConfig?.version ?? '';

function bookDetail(s: BookState): string {
  if (s.kind === 'ready') return `${Math.round(s.bytes / 1e6)} MB`;
  if (s.kind === 'downloading') return `${s.total ? Math.round((100 * s.written) / s.total) : 0}%`;
  if (s.kind === 'none') return 'Not downloaded';
  return '';
}

export default function Settings() {
  const { repertoires } = useRepertoires();
  const book = useBookState();
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenTitle title="Settings" />

        <SectionLabel>Your data</SectionLabel>
        <ListGroup>
          <ListRow
            icon={icons.backup}
            iconColor="#3A7BD5"
            title="Back up and restore"
            detail={`${repertoires.length} ${repertoires.length === 1 ? 'repertoire' : 'repertoires'}`}
            onPress={() => router.push('/backup')}
            last
          />
        </ListGroup>
        <Text style={styles.note}>Everything stays on this phone. Back up to keep a copy in Files, iCloud Drive or Google Drive.</Text>

        <SectionLabel>Opening book</SectionLabel>
        <ListGroup>
          <ListRow
            icon={icons.book}
            iconColor="#9B59B6"
            title="Opening book"
            detail={bookDetail(book)}
            onPress={() => router.push('/book')}
            last
          />
        </ListGroup>
        <Text style={styles.note}>The moves people play most from each position, from millions of Lichess games.</Text>

        <SectionLabel>About</SectionLabel>
        <ListGroup>
          {/* Keep this row: the GPL requires the licence notices to stay easy to find. Never put it behind a paywall. */}
          <ListRow icon={icons.info} iconColor="#6B7280" title="About and licences" detail={VERSION} onPress={() => router.push('/licenses')} />
          <ListRow
            icon={icons.code}
            iconColor="#4CAF7A"
            title="Source code"
            onPress={SOURCE_URL ? () => Linking.openURL(SOURCE_URL) : undefined}
            last
          />
        </ListGroup>
        <Text style={styles.note}>
          OpeningForge is free software under the GNU GPL version 3 or later, and uses the Stockfish chess engine. It is not
          affiliated with or endorsed by Chess.com or Lichess.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.xl, paddingTop: space.sm, paddingBottom: space.xxl },
  note: { ...type.callout, fontSize: 13, color: colors.faint, marginTop: space.sm, marginHorizontal: space.xs },
});
