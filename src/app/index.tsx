import { Stack, router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Side, countUserMoves, createRepertoire } from '../lib/repertoire';
import { dueCount, nextDueLabel } from '../lib/srs';
import { useRepertoires } from '../lib/store';
import { colors } from '../theme';

export default function Home() {
  const { repertoires, loaded, upsert, remove } = useRepertoires();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [side, setSide] = useState<Side>('w');

  const create = () => {
    const rep = createRepertoire(name.trim() || (side === 'w' ? 'White repertoire' : 'Black repertoire'), side);
    upsert(rep);
    setCreating(false);
    setName('');
    router.push(`/rep/${rep.id}`);
  };

  const confirmDelete = (id: string, repName: string) => {
    Alert.alert('Delete repertoire?', `"${repName}" and all its lines will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove(id) },
    ]);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.push('/licenses')} hitSlop={10} accessibilityLabel="About and licences">
              <Text style={styles.headerLink}>About</Text>
            </Pressable>
          ),
        }}
      />
      <FlatList
        data={repertoires}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        ListEmptyComponent={
          loaded ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No repertoires yet</Text>
              <Text style={styles.muted}>
                Create one for White or Black, play your moves on the board, then drill them until they stick.
              </Text>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const due = dueCount(item);
          const total = countUserMoves(item);
          return (
            <Pressable
              style={styles.card}
              onPress={() => router.push(`/rep/${item.id}`)}
              onLongPress={() => confirmDelete(item.id, item.name)}
            >
              <View style={styles.cardTop}>
                <View style={[styles.sideDot, { backgroundColor: item.side === 'w' ? '#fff' : '#000' }]} />
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.name}
                </Text>
              </View>
              <Text style={styles.muted}>
                {total} {total === 1 ? 'move' : 'moves'} to know · {nextDueLabel(item)}
              </Text>
              <View style={styles.row}>
                <Pressable style={styles.btn} onPress={() => router.push(`/rep/${item.id}`)}>
                  <Text style={styles.btnText}>Edit lines</Text>
                </Pressable>
                <Pressable
                  style={[styles.btn, styles.btnPrimary, total === 0 && styles.btnDisabled]}
                  disabled={total === 0}
                  onPress={() => router.push(`/drill/${item.id}`)}
                >
                  <Text style={[styles.btnText, styles.btnPrimaryText]}>{due > 0 ? `Drill (${due})` : 'Drill'}</Text>
                </Pressable>
              </View>
            </Pressable>
          );
        }}
        ListFooterComponent={
          <View style={{ gap: 12 }}>
            <Pressable style={[styles.btn, styles.newBtn]} onPress={() => setCreating(true)}>
              <Text style={styles.btnText}>+ New repertoire</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/backup')} hitSlop={8} style={styles.footerLink}>
              <Text style={styles.footerLinkText}>Back up and restore</Text>
            </Pressable>
          </View>
        }
      />
      {repertoires.length > 0 ? <Text style={styles.hint}>Long-press a repertoire to delete it.</Text> : null}

      <Modal visible={creating} transparent animationType="fade" onRequestClose={() => setCreating(false)}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <Text style={styles.cardTitle}>New repertoire</Text>
            <TextInput
              placeholder="Name, e.g. Italian Game"
              placeholderTextColor={colors.muted}
              value={name}
              onChangeText={setName}
              style={styles.input}
              autoFocus
            />
            <Text style={styles.muted}>I play</Text>
            <View style={styles.row}>
              {(['w', 'b'] as Side[]).map((s) => (
                <Pressable key={s} style={[styles.btn, side === s && styles.btnPrimary]} onPress={() => setSide(s)}>
                  <Text style={[styles.btnText, side === s && styles.btnPrimaryText]}>{s === 'w' ? 'White' : 'Black'}</Text>
                </Pressable>
              ))}
            </View>
            <View style={[styles.row, { marginTop: 8 }]}>
              <Pressable style={styles.btn} onPress={() => setCreating(false)}>
                <Text style={styles.btnText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.btn, styles.btnPrimary]} onPress={create}>
                <Text style={[styles.btnText, styles.btnPrimaryText]}>Create</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  card: { backgroundColor: colors.card, borderRadius: 12, padding: 14, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sideDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: colors.border },
  cardTitle: { color: colors.text, fontSize: 18, fontWeight: '700', flexShrink: 1 },
  muted: { color: colors.muted, fontSize: 14 },
  row: { flexDirection: 'row', gap: 10 },
  btn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: colors.cardAlt,
    alignItems: 'center',
  },
  btnPrimary: { backgroundColor: colors.accent },
  btnDisabled: { opacity: 0.4 },
  btnText: { color: colors.text, fontWeight: '600' },
  btnPrimaryText: { color: '#000' },
  newBtn: { marginTop: 4, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
  emptyBox: { padding: 20, gap: 8, alignItems: 'center' },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  footerLink: { alignItems: 'center', paddingVertical: 6 },
  footerLinkText: { color: colors.accent, fontSize: 15 },
  headerLink: { color: colors.accent, fontSize: 16 },
  hint: { color: colors.muted, fontSize: 12, textAlign: 'center', paddingBottom: 8 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: colors.card, borderRadius: 14, padding: 18, gap: 10 },
  input: {
    backgroundColor: colors.bg,
    color: colors.text,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
});
