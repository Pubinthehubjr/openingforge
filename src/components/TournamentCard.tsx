import { router } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Phase, Tournament, countdown, dateOf, daysUntil, monthGrid, phaseOf } from '../lib/tournament';
import { setTournament } from '../lib/trainingService';
import { colors, radius, space, type } from '../theme';
import { Button, Icon, icons } from './ui';

const ADVICE: Record<Phase, string> = {
  build: 'There is time to learn new lines, so your plan starts with your gaps.',
  sharpen: 'Your plan now drills what you know and fixes what you miss.',
  refresh: 'Nothing new now. Your plan keeps every line fresh.',
};

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** The name and first day of a tournament. */
export function TournamentSheet({ visible, onClose, tournament, today }: { visible: boolean; onClose: () => void; tournament: Tournament | null; today: string }) {
  const [name, setName] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [month, setMonth] = useState(() => dateOf(today));
  const coming = phaseOf(tournament, today);
  const open = () => {
    const going = tournament && daysUntil(tournament.day, today) >= 0 ? tournament : null;
    setName(going?.name ?? '');
    setDay(going?.day ?? null);
    setMonth(dateOf(going?.day ?? today));
  };
  const turn = (by: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + by, 1, 12));
  const first = month.getFullYear() === dateOf(today).getFullYear() && month.getMonth() === dateOf(today).getMonth();
  const save = () => {
    if (!day) return;
    setTournament({ name: name.trim() || 'Tournament', day });
    onClose();
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} onShow={open}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <Text style={type.title}>{coming ? countdown(tournament!.day, today) : 'Add a tournament'}</Text>
          <Text style={type.callout}>{coming ? (daysUntil(tournament!.day, today) === 0 ? 'Good luck! Have a quick look at your lines, then go and play them.' : ADVICE[coming]) : 'Your daily plan will get you ready for it.'}</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Name"
            placeholderTextColor={colors.faint}
            maxLength={60}
            returnKeyType="done"
            accessibilityLabel="Tournament name"
          />
          <View style={styles.month}>
            <Turn label="Month before" icon="back" disabled={first} onPress={() => turn(-1)} />
            <Text style={[type.headline, { flex: 1, textAlign: 'center' }]}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
            <Turn label="Month after" icon="chevron" onPress={() => turn(1)} />
          </View>
          <View style={{ gap: 2 }}>
            <View style={styles.week}>
              {LETTERS.map((l, i) => (
                <Text key={i} style={styles.letter}>
                  {l}
                </Text>
              ))}
            </View>
            {monthGrid(month.getFullYear(), month.getMonth()).map((week, i) => (
              <View key={i} style={styles.week}>
                {week.map((d, j) => {
                  const past = !d || d < today;
                  return (
                    <Pressable
                      key={j}
                      accessibilityRole="button"
                      accessibilityLabel={d ? dateOf(d).toDateString() : undefined}
                      accessibilityState={{ selected: d === day, disabled: past }}
                      disabled={past}
                      onPress={() => setDay(d)}
                      style={[styles.day, !!d && d === day && styles.dayOn]}
                    >
                      <Text style={[styles.dayText, past && { color: colors.faint }, !!d && d === day && { color: colors.onAccent }]}>{d ? Number(d.slice(8)) : ''}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
          <Button title="Save" disabled={!day} onPress={save} />
          {coming ? (
            <Button
              title="Prepare for an opponent"
              kind="secondary"
              icon={icons.opponent}
              onPress={() => {
                onClose();
                router.push('/opponent');
              }}
            />
          ) : null}
          {coming ? (
            <Button
              title="Remove"
              kind="ghost"
              onPress={() => {
                setTournament(null);
                onClose();
              }}
            />
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Turn({ label, icon, disabled, onPress }: { label: string; icon: 'back' | 'chevron'; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} hitSlop={8} onPress={onPress} style={[styles.turn, disabled && { opacity: 0.3 }]}>
      <Icon name={icons[icon]} size={16} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.xl, paddingBottom: space.xxl, gap: space.md },
  input: { backgroundColor: colors.bg, color: colors.text, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, fontSize: 16 },
  month: { flexDirection: 'row', alignItems: 'center' },
  turn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row' },
  letter: { flex: 1, textAlign: 'center', color: colors.muted, fontSize: 12, fontWeight: '600', paddingVertical: 4 },
  day: { flex: 1, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  dayOn: { backgroundColor: colors.accent },
  dayText: { color: colors.text, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
