import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Board } from '../../components/Board';
import { NewRepertoireSheet } from '../../components/NewRepertoireSheet';
import { Badge, Button, Card, Icon, ProgressBar, ScreenTitle, icons } from '../../components/ui';
import { Repertoire, countUserMoves } from '../../lib/repertoire';
import { dueCount, nextDueLabel } from '../../lib/srs';
import { learnedCount, mainLineFen } from '../../lib/stats';
import { useRepertoires } from '../../lib/store';
import { colors, radius, space, type } from '../../theme';

const PREVIEW = 92;

export default function Repertoires() {
  const { repertoires, loaded, remove } = useRepertoires();
  const [creating, setCreating] = useState(false);

  const confirmDelete = (rep: Repertoire) => {
    Alert.alert('Delete repertoire?', `"${rep.name}" and all its lines will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove(rep.id) },
    ]);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        data={repertoires}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
        ListHeaderComponent={
          <ScreenTitle
            title="Repertoires"
            subtitle={repertoires.length > 0 ? 'Tap to edit · long-press to delete' : undefined}
            action={{ icon: icons.add, label: 'New repertoire', onPress: () => setCreating(true) }}
          />
        }
        ListEmptyComponent={
          loaded ? (
            <Card style={styles.empty}>
              <Text style={type.title}>No repertoires yet</Text>
              <Text style={[type.callout, { textAlign: 'center' }]}>
                Make one for each opening you play, as White or as Black. You can also import lines from a PGN file.
              </Text>
              <Button title="New repertoire" icon={icons.add} onPress={() => setCreating(true)} style={{ alignSelf: 'stretch' }} />
            </Card>
          ) : undefined
        }
        renderItem={({ item }) => <RepertoireCard rep={item} onLongPress={() => confirmDelete(item)} />}
      />
      <NewRepertoireSheet visible={creating} onClose={() => setCreating(false)} />
    </SafeAreaView>
  );
}

function RepertoireCard({ rep, onLongPress }: { rep: Repertoire; onLongPress: () => void }) {
  const total = countUserMoves(rep);
  const due = dueCount(rep);
  const learned = learnedCount(rep);
  return (
    <Card onPress={() => router.push(`/rep/${rep.id}`)} onLongPress={onLongPress} style={styles.card}>
      <View style={styles.preview} pointerEvents="none">
        <Board fen={mainLineFen(rep)} size={PREVIEW} orientation={rep.side} coordinates={false} />
      </View>
      <View style={styles.body}>
        <Text style={type.headline} numberOfLines={1}>
          {rep.name}
        </Text>
        <Text style={type.callout}>
          {rep.side === 'w' ? 'White' : 'Black'} · {total} {total === 1 ? 'move' : 'moves'}
        </Text>
        <View style={styles.meta}>
          {due > 0 ? <Badge label={`${due} due`} /> : <Text style={styles.next}>{nextDueLabel(rep)}</Text>}
        </View>
        <View style={styles.footer}>
          <View style={{ flex: 1 }}>
            <ProgressBar value={total === 0 ? 0 : learned / total} color={colors.good} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Drill ${rep.name}`}
            disabled={total === 0}
            onPress={() => router.push(`/drill/${rep.id}`)}
            hitSlop={8}
            style={({ pressed }) => [styles.drill, total === 0 && { opacity: 0.35 }, pressed && { opacity: 0.7 }]}
          >
            <Icon name={icons.play} size={11} color={colors.onAccent} />
            <Text style={styles.drillText}>Drill</Text>
          </Pressable>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.xl, paddingTop: space.sm, paddingBottom: space.xxl },
  empty: { alignItems: 'center', gap: space.md, padding: space.xl },
  card: { flexDirection: 'row', gap: space.lg, padding: space.md },
  preview: { width: PREVIEW, height: PREVIEW, borderRadius: radius.sm, overflow: 'hidden' },
  body: { flex: 1, gap: 3, justifyContent: 'center' },
  meta: { flexDirection: 'row', marginTop: 2 },
  next: { color: colors.faint, fontSize: 13 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.sm },
  drill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.accent,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  drillText: { color: colors.onAccent, fontWeight: '700', fontSize: 13 },
});
