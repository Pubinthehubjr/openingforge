import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { cleanUsername } from '../lib/lichess';
import { OPPONENT_GAMES, addOpponent, clearOpponentError, useOpponents } from '../lib/opponentService';
import { colors, radius, space, type } from '../theme';
import { Button, Card, ProgressBar } from './ui';

/** Asks for a Lichess username and reads that player's games. */
export function OpponentSearch({ title, onFound }: { title: string; onFound: (id: string) => void }) {
  const { checking, error } = useOpponents();
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  useEffect(() => clearOpponentError, []);
  const go = async () => {
    const name = cleanUsername(text);
    setBad(!name);
    if (!name) return;
    const id = await addOpponent(name);
    if (id) onFound(id);
  };
  return (
    <Card style={{ gap: space.md }}>
      <Text style={type.title}>{title}</Text>
      <Text style={type.callout}>Enter their Lichess username to see what they play, then spar against their openings.</Text>
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={(t) => (setText(t), setBad(false), clearOpponentError())}
        placeholder="Lichess username"
        placeholderTextColor={colors.faint}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        returnKeyType="go"
        editable={!checking}
        onSubmitEditing={() => void go()}
        accessibilityLabel="Their Lichess username"
      />
      {bad ? <Text style={styles.error}>That doesn't look like a Lichess username.</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <CheckingGames />
      <Button title={`Read their last ${OPPONENT_GAMES} games`} onPress={() => void go()} loading={!!checking} disabled={!text.trim()} />
    </Card>
  );
}

/** How far reading someone's games has got, if it is going on. */
export function CheckingGames() {
  const { checking } = useOpponents();
  if (!checking) return null;
  return (
    <View style={{ gap: space.sm }}>
      <ProgressBar value={checking.total ? checking.done / checking.total : 0} />
      <Text style={type.callout}>{checking.total ? `Reading game ${checking.done} of ${checking.total}…` : 'Getting their games from Lichess…'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  input: { backgroundColor: colors.bg, color: colors.text, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, fontSize: 16 },
  error: { ...type.callout, color: colors.bad },
});
