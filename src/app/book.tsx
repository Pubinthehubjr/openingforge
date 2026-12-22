import { Chess } from 'chess.js';
import React, { useMemo } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, ProgressBar } from '../components/ui';
import { BookMove } from '../book/appBook';
import { cancelDownload, deleteBook, downloadBook, getBook, refreshBook, updateBook, useBookState } from '../book/bookStore';
import { colors, radius, space, type } from '../theme';

const mb = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;
const millions = (n: number) => `${(n / 1e6).toFixed(1)} million`;
const pct = (part: number, whole: number) => (whole ? `${Math.round((100 * part) / whole)}%` : '–');

/** The most played first moves, as proof the book works: "1. e4  62%  (strong players 53%)". */
function FirstMoves({ version }: { version: unknown }) {
  const rows = useMemo(() => {
    const book = getBook();
    const start = new Chess();
    const moves: BookMove[] = book?.movesFromFen(start.fen()) ?? [];
    const all = moves.reduce((t, m) => t + m.all.games, 0), strong = moves.reduce((t, m) => t + m.strong.games, 0);
    return moves.slice(0, 5).map((m) => {
      const san = new Chess().move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4) }).san;
      return { san, all: pct(m.all.games, all), strong: pct(m.strong.games, strong) };
    });
    // `version` changes when an updated book replaces the old one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
  if (!rows.length) return null;
  return (
    <View style={styles.table}>
      <View style={styles.tr}>
        <Text style={[styles.th, styles.moveCol]}>First move</Text>
        <Text style={styles.th}>All players</Text>
        <Text style={styles.th}>2000+</Text>
      </View>
      {rows.map((r) => (
        <View key={r.san} style={styles.tr}>
          <Text style={[styles.td, styles.moveCol]}>1. {r.san}</Text>
          <Text style={styles.td}>{r.all}</Text>
          <Text style={styles.td}>{r.strong}</Text>
        </View>
      ))}
    </View>
  );
}

export default function BookScreen() {
  const s = useBookState();

  const confirmDownload = (bytes: number) =>
    Alert.alert('Download the opening book?', `It is ${mb(bytes)}, so Wi-Fi is best. Keep the app open until it finishes.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Download', onPress: () => void downloadBook() },
    ]);

  const confirmUpdate = (bytes: number) =>
    Alert.alert('Update the opening book?', `It is ${mb(bytes)}, so Wi-Fi is best. Keep the app open until it finishes.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Update', onPress: () => void updateBook() },
    ]);

  const confirmDelete = (bytes: number) =>
    Alert.alert('Delete the opening book?', `This frees ${mb(bytes)}. You can download it again at any time.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: deleteBook },
    ]);

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={type.headline}>Opening book</Text>
          <Text style={styles.p}>
            Shows the moves people actually play from each position, and how they score, counted from millions of rated
            Lichess games (no bullet), with a separate count for strong players (2000+).
          </Text>

          {s.kind === 'loading' ? <ActivityIndicator color={colors.accent} /> : null}

          {s.kind === 'none' && !s.available ? (
            <Text style={styles.muted}>The opening book can't be downloaded in this version of the app yet.</Text>
          ) : null}

          {s.kind === 'none' && s.available ? (
            <>
              {s.manifest ? (
                <Text style={styles.muted}>
                  {millions(s.manifest.positions)} positions from {millions(s.manifest.sourceGames)} games
                  {s.manifest.months > 1 ? ` over ${s.manifest.months} months` : ''}. Download size {mb(s.manifest.bytes)}.
                </Text>
              ) : null}
              {s.error ? <Text style={styles.error}>{s.error}</Text> : null}
              {s.manifest ? (
                <Button title={`Download (${mb(s.manifest.bytes)})`} onPress={() => confirmDownload(s.manifest!.bytes)} />
              ) : s.error ? (
                <Button title="Try again" kind="secondary" onPress={refreshBook} />
              ) : (
                <ActivityIndicator color={colors.accent} />
              )}
            </>
          ) : null}

          {s.kind === 'downloading' ? (
            <>
              <ProgressBar value={s.total ? s.written / s.total : 0} />
              <Text style={styles.muted}>
                {mb(s.written)} of {mb(s.total)} · {pct(s.written, s.total)}
              </Text>
              <Button title="Cancel download" kind="secondary" onPress={cancelDownload} />
            </>
          ) : null}

          {s.kind === 'ready' ? (
            <>
              <Text style={styles.muted}>
                Ready. {millions(s.info.positions)} positions from {millions(s.info.sourceGames)} games
                {s.info.months > 1 ? ` over ${s.info.months} months` : ''}. A position is included once {s.info.minGames}{' '}
                games reached it. Uses {mb(s.bytes)} on this phone.
              </Text>
              {s.update ? (
                <View style={styles.update}>
                  <Text style={type.headline}>A newer book is available</Text>
                  <Text style={styles.muted}>
                    {millions(s.update.positions)} positions from {millions(s.update.sourceGames)} games
                    {s.update.months > 1 ? ` over ${s.update.months} months` : ''}. Download size {mb(s.update.bytes)}. Your
                    current book keeps working until the new one is ready.
                  </Text>
                  {s.updateError ? <Text style={styles.error}>{s.updateError}</Text> : null}
                  {s.updating ? (
                    <>
                      <ProgressBar value={s.updating.total ? s.updating.written / s.updating.total : 0} />
                      <Text style={styles.muted}>
                        {mb(s.updating.written)} of {mb(s.updating.total)} · {pct(s.updating.written, s.updating.total)}
                      </Text>
                      <Button title="Cancel update" kind="secondary" onPress={cancelDownload} />
                    </>
                  ) : (
                    <Button title={`Update (${mb(s.update.bytes)})`} onPress={() => confirmUpdate(s.update!.bytes)} />
                  )}
                </View>
              ) : null}
              <FirstMoves version={s.info} />
              <Button title="Delete opening book" kind="secondary" onPress={() => confirmDelete(s.bytes)} />
            </>
          ) : null}
        </View>
        <Text style={styles.note}>
          The book downloads from GitHub, which sees your device's internet address like any website. Game data from the
          Lichess open database (database.lichess.org), public domain (CC0).
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  card: { backgroundColor: colors.card, borderRadius: radius.md, padding: space.lg, gap: space.md },
  p: { ...type.body },
  muted: { ...type.callout },
  error: { ...type.callout, color: colors.bad },
  note: { ...type.callout, fontSize: 13, color: colors.faint, marginHorizontal: space.xs },
  update: { backgroundColor: colors.bg, borderRadius: radius.sm, padding: space.md, gap: space.sm, borderWidth: 1, borderColor: colors.accent },
  table: { backgroundColor: colors.bg, borderRadius: radius.sm, padding: space.md, gap: space.xs },
  tr: { flexDirection: 'row' },
  th: { ...type.caption, flex: 1, textAlign: 'right' },
  td: { ...type.body, flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
  moveCol: { textAlign: 'left' },
});
