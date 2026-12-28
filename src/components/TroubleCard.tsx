import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TROUBLE_DRILL, troubleSpots, troubleTitle } from '../lib/trouble';
import { useRepertoires } from '../lib/store';
import { colors, space, type } from '../theme';
import { Button, Card, Icon, icons } from './ui';

const SHOWN = 3;

/** The moves that keep going wrong, with a short drill of just those. Not there if there are none. */
export function TroubleCard() {
  const { repertoires } = useRepertoires();
  const spots = useMemo(() => troubleSpots(repertoires), [repertoires]);
  if (spots.length === 0) return null;
  const n = Math.min(spots.length, TROUBLE_DRILL);
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Icon name={icons.trouble} size={14} color={colors.accent} />
        <Text style={type.caption}>Trouble spots</Text>
      </View>
      <Text style={type.headline}>
        {spots.length} {spots.length === 1 ? 'move' : 'moves'} you keep missing
      </Text>
      <Text style={type.callout}>
        {spots
          .slice(0, SHOWN)
          .map((s) => troubleTitle(repertoires.find((r) => r.side === s.side)!, s))
          .join('\n')}
      </Text>
      <Button
        title={spots.length > n ? `Drill the worst ${n}` : n === 1 ? 'Drill it' : 'Drill them'}
        kind="secondary"
        icon={icons.play}
        onPress={() => router.push('/drill/trouble')}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm, marginTop: space.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
