import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BackupError,
  BackupFile,
  backupFileName,
  backupToText,
  createBackup,
  mergeRepertoires,
  parseBackup,
  summarize,
} from '../lib/backup';
import { addPractice, currentPractice } from '../lib/practiceService';
import { Repertoire } from '../lib/repertoire';
import { useRepertoires } from '../lib/store';
import { addPunished, currentPunished } from '../book/punishService';
import { addTraining, currentExtras } from '../lib/trainingService';
import { colors } from '../theme';

/** Where the repertoires are kept just before a restore, so the restore can be undone. */
const SAFETY_KEY = 'openingforge:before-restore:v1';

interface SafetyCopy {
  savedAt: number;
  repertoires: Repertoire[];
}

const formatDate = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function Backup() {
  const { repertoires, loaded, replaceAll } = useRepertoires();
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<BackupFile | null>(null);
  const [safety, setSafety] = useState<SafetyCopy | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(SAFETY_KEY)
      .then((raw) => setSafety(raw ? (JSON.parse(raw) as SafetyCopy) : null))
      .catch(() => setSafety(null));
  }, []);

  const backUp = useCallback(async () => {
    setBusy(true);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Sharing is not available', 'This device cannot share files.');
        return;
      }
      const backup = createBackup(repertoires, Constants.expoConfig?.version ?? '', Date.now(), {
        ...currentExtras(),
        practice: currentPractice(),
        punished: currentPunished(),
      });
      const file = new File(Paths.cache, backupFileName());
      file.create({ overwrite: true });
      await file.write(backupToText(backup));
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Save backup' });
    } catch (e) {
      Alert.alert('Backup failed', String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  }, [repertoires]);

  const pickFile = useCallback(async () => {
    setBusy(true);
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true });
      if (res.canceled) return;
      const text = await new File(res.assets[0].uri).text();
      setPicked(parseBackup(text));
    } catch (e) {
      const message = e instanceof BackupError ? e.message : `The file could not be read. ${String((e as Error)?.message ?? e)}`;
      Alert.alert('Cannot restore this file', message);
    } finally {
      setBusy(false);
    }
  }, []);

  /** Keeps the current repertoires so the restore can be undone, then applies `next`. */
  const apply = useCallback(
    async (next: Repertoire[]) => {
      const copy: SafetyCopy = { savedAt: Date.now(), repertoires };
      try {
        await AsyncStorage.setItem(SAFETY_KEY, JSON.stringify(copy));
      } catch (e) {
        Alert.alert('Restore stopped', 'Your current repertoires could not be saved first, so nothing was changed.');
        return false;
      }
      setSafety(copy);
      replaceAll(next);
      setPicked(null);
      return true;
    },
    [repertoires, replaceAll],
  );

  const replaceEverything = useCallback(() => {
    if (!picked) return;
    Alert.alert(
      'Replace everything?',
      `Your ${plural(repertoires.length, 'repertoire')} on this phone will be replaced by the ${plural(picked.repertoires.length, 'repertoire')} in the backup. You can undo this afterwards.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Replace',
          style: 'destructive',
          onPress: async () => {
            if (!(await apply(picked.repertoires))) return;
            addPractice(picked.practice ?? {});
            addTraining(picked);
            addPunished(picked.punished);
            Alert.alert('Restored', `${plural(picked.repertoires.length, 'repertoire')} restored.`);
          },
        },
      ],
    );
  }, [picked, repertoires.length, apply]);

  const addToCurrent = useCallback(async () => {
    if (!picked) return;
    const { result, added, skipped } = mergeRepertoires(repertoires, picked.repertoires);
    if (added === 0) {
      addPractice(picked.practice ?? {});
      addTraining(picked);
      addPunished(picked.punished);
      setPicked(null);
      Alert.alert('Nothing to add', 'Everything in this backup is already on this phone.');
      return;
    }
    if (await apply(result)) {
      addPractice(picked.practice ?? {});
      addTraining(picked);
      addPunished(picked.punished);
      const extra = skipped ? ` ${plural(skipped, 'repertoire')} already here unchanged.` : '';
      Alert.alert('Restored', `${plural(added, 'repertoire')} added.${extra}`);
    }
  }, [picked, repertoires, apply]);

  const undo = useCallback(() => {
    if (!safety) return;
    Alert.alert(
      'Undo the last restore?',
      `Your repertoires go back to how they were on ${formatDate(safety.savedAt)}, before the restore. Changes made since then are lost.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Undo restore',
          style: 'destructive',
          onPress: async () => {
            replaceAll(safety.repertoires);
            await AsyncStorage.removeItem(SAFETY_KEY).catch(() => undefined);
            setSafety(null);
          },
        },
      ],
    );
  }, [safety, replaceAll]);

  const summary = picked ? summarize(picked) : null;

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.h2}>Back up</Text>
          <Text style={styles.p}>
            Saves all your repertoires, notes and drill progress in one file. Choose Save to Files (iCloud Drive keeps it
            safe if you lose your phone), AirDrop it to a computer, or email it to yourself.
          </Text>
          <Pressable
            style={[styles.btn, styles.primary, (busy || !loaded || repertoires.length === 0) && styles.disabled]}
            disabled={busy || !loaded || repertoires.length === 0}
            onPress={backUp}
          >
            <Text style={[styles.btnText, styles.primaryText]}>Back up now</Text>
          </Pressable>
          {loaded && repertoires.length === 0 ? <Text style={styles.muted}>Nothing to back up yet.</Text> : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.h2}>Restore</Text>
          <Text style={styles.p}>Opens a backup file and shows what is in it before anything changes.</Text>
          {picked && summary ? (
            <View style={styles.preview}>
              <Text style={styles.previewTitle}>
                {plural(summary.repertoires, 'repertoire')}, {plural(summary.moves, 'move')}
              </Text>
              {summary.createdAt ? <Text style={styles.muted}>Backed up {formatDate(summary.createdAt)}</Text> : null}
              <Text style={styles.muted} numberOfLines={3}>
                {picked.repertoires.map((r) => r.name).join(', ')}
              </Text>
              <Pressable style={[styles.btn, styles.primary]} onPress={addToCurrent}>
                <Text style={[styles.btnText, styles.primaryText]}>Add to what's here</Text>
              </Pressable>
              <Pressable style={[styles.btn, styles.danger]} onPress={replaceEverything}>
                <Text style={styles.btnText}>Replace everything</Text>
              </Pressable>
              <Pressable style={styles.btn} onPress={() => setPicked(null)}>
                <Text style={styles.btnText}>Cancel</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable style={[styles.btn, busy && styles.disabled]} disabled={busy} onPress={pickFile}>
              <Text style={styles.btnText}>Choose a backup file</Text>
            </Pressable>
          )}
        </View>

        {safety ? (
          <View style={styles.card}>
            <Text style={styles.h2}>Undo last restore</Text>
            <Text style={styles.p}>
              Your repertoires from just before the last restore ({formatDate(safety.savedAt)},{' '}
              {plural(safety.repertoires.length, 'repertoire')}) are kept until the next restore.
            </Text>
            <Pressable style={styles.btn} onPress={undo}>
              <Text style={styles.btnText}>Undo last restore</Text>
            </Pressable>
          </View>
        ) : null}

        {busy ? <ActivityIndicator color={colors.accent} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  card: { backgroundColor: colors.card, borderRadius: 12, padding: 14, gap: 10 },
  h2: { color: colors.text, fontSize: 18, fontWeight: '700' },
  p: { color: colors.text, fontSize: 14, lineHeight: 20 },
  muted: { color: colors.muted, fontSize: 13 },
  preview: { gap: 8, backgroundColor: colors.bg, borderRadius: 10, padding: 12 },
  previewTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  btn: { paddingVertical: 11, borderRadius: 8, backgroundColor: colors.cardAlt, alignItems: 'center' },
  primary: { backgroundColor: colors.accent },
  danger: { backgroundColor: colors.bad },
  disabled: { opacity: 0.4 },
  btnText: { color: colors.text, fontWeight: '600' },
  primaryText: { color: '#000' },
});
