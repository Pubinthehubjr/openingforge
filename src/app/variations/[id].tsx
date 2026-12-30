import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Icon, icons } from '../../components/ui';
import { dueLeaves } from '../../lib/drill';
import { SIDE_IDS, findGroup, groupKey, openingTitle, parseKey, playedAsBoth } from '../../lib/groups';
import { useRepertoires } from '../../lib/store';
import { Variation, variationsOf } from '../../lib/variations';
import { colors, space, type } from '../../theme';

/** Every variation of an opening, to drill just one of them, or a single line of it. */
export default function Variations() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { get, repertoires } = useRepertoires();
  const key = parseKey(id ?? '');
  const rep = key ? get(SIDE_IDS[key.side]) : undefined;
  const group = useMemo(() => (rep && key?.name ? findGroup(rep, key.name) : undefined), [rep, key?.name]);
  const variations = useMemo(() => (rep && group ? variationsOf(rep, group) : []), [rep, group]);
  const due = useMemo(() => (rep ? dueLeaves(rep) : new Set<string>()), [rep]);
  const both = useMemo(() => playedAsBoth(repertoires), [repertoires]);
  const [open, setOpen] = useState<string | null | undefined>(undefined);

  const drill = (leaves: string[]) => router.push(`/drill/${encodeURIComponent(groupKey(key!.side, key!.name))}?lines=${encodeURIComponent(leaves.join(','))}`);

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: key?.name ? openingTitle(key.name, key.side, both) : 'Variations' }} />
      <ScrollView contentContainerStyle={styles.content}>
        {variations.map((v) => (
          <VariationCard
            key={v.name ?? ''}
            v={v}
            due={v.lines.filter((l) => due.has(l.leaf)).length}
            open={open === v.name}
            onToggle={() => setOpen(open === v.name ? undefined : v.name)}
            onDrill={drill}
          />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function VariationCard({ v, due, open, onToggle, onDrill }: { v: Variation; due: number; open: boolean; onToggle: () => void; onDrill: (leaves: string[]) => void }) {
  const n = v.lines.length;
  return (
    <Card style={{ gap: space.md }}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          disabled={n === 1}
          onPress={onToggle}
          style={{ flex: 1, gap: 4 }}
        >
          <Text style={type.headline}>{v.name ?? 'Other lines'}</Text>
          <View style={styles.row}>
            <Text style={[type.callout, due > 0 && { color: colors.accent }]}>
              {n} {n === 1 ? 'line' : 'lines'}
              {due > 0 ? `, ${due} due` : ''}
            </Text>
            {n > 1 ? <Icon name={open ? icons.up : icons.down} size={12} color={colors.faint} /> : null}
          </View>
        </Pressable>
        <Button title="Drill" kind="secondary" onPress={() => onDrill(v.lines.map((l) => l.leaf))} />
      </View>
      {open
        ? v.lines.map((l) => (
            <Pressable key={l.leaf} accessibilityRole="button" accessibilityLabel={`Drill ${l.name ?? ''} ${l.moves}`} onPress={() => onDrill([l.leaf])} style={({ pressed }) => [styles.line, pressed && { opacity: 0.6 }]}>
              <View style={{ flex: 1, gap: 2 }}>
                {l.name ? <Text style={type.body}>{l.name}</Text> : null}
                <Text style={type.callout}>{l.moves || 'The main line'}</Text>
              </View>
              <Icon name={icons.play} size={13} color={colors.accent} />
            </Pressable>
          ))
        : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.page, paddingTop: space.md, paddingBottom: space.xxl, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
