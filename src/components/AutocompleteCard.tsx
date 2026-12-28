import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { CompletedLine, completeLines } from '../book/autocomplete';
import { getBook } from '../book/bookStore';
import { useEngine } from '../engine/EngineProvider';
import type { LineEntry } from '../lib/line';
import type { Evaluate } from '../lib/mistakes';
import { Repertoire, moveLabel } from '../lib/repertoire';
import { colors, radius, space, type } from '../theme';
import { Button, Icon, icons } from './ui';

interface Props {
  rep: Repertoire;
  /** The moves of the started line, up to the board position. */
  start: LineEntry[];
  /** Shows a line on the board. */
  onPreview: (line: CompletedLine) => void;
  onAdd: (chosen: CompletedLine[]) => void;
  onCancel: () => void;
}

/** Finds lines that carry on from `start`, then lets the user look them over and choose which to add. */
export function AutocompleteCard({ rep, start, onPreview, onAdd, onCancel }: Props) {
  const { evaluate, stop, status } = useEngine();
  const [moves, setMoves] = useState(0);
  const [lines, setLines] = useState<CompletedLine[] | null>(null);
  const [left, setLeft] = useState<ReadonlySet<number>>(new Set());
  const [open, setOpen] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The work is for the line as it was when the button was tapped.
  const task = useRef({ rep, start, onPreview });

  useEffect(() => {
    if (status !== 'ready') return;
    let live = true;
    let searching = true;
    const patient: Evaluate = async (fen, opts) => {
      for (let tries = 1; ; tries++) {
        try {
          return await evaluate(fen, opts);
        } catch (e) {
          // No answer in time, perhaps because the phone was asleep: ask again.
          if (!live) return null;
          if (tries === 3) throw e;
        }
      }
    };
    void completeLines({
      rep: task.current.rep,
      start: task.current.start,
      lookup: (fen) => getBook()?.movesFromFen(fen),
      evaluate: patient,
      onProgress: (n) => live && setMoves(n),
    })
      .then((found) => {
        if (!live) return;
        if (!found) return setFailed(true);
        setLines(found);
        if (found[0]) task.current.onPreview(found[0]);
      })
      .catch((e) => {
        console.warn('Autocomplete failed', e);
        if (live) setFailed(true);
      })
      .finally(() => {
        searching = false;
      });
    return () => {
      live = false;
      if (searching) stop();
    };
  }, [status, evaluate, stop, attempt]);

  if (failed || status === 'error') {
    return (
      <View style={styles.card}>
        <Text style={type.body}>Stockfish stopped before the lines were ready.</Text>
        <View style={styles.buttons}>
          <Button title="Cancel" kind="secondary" style={styles.button} onPress={onCancel} />
          {status === 'error' ? null : (
            <Button
              title="Try again"
              style={styles.button}
              onPress={() => {
                setFailed(false);
                setMoves(0);
                setAttempt((n) => n + 1);
              }}
            />
          )}
        </View>
      </View>
    );
  }

  if (!lines) {
    return (
      <View style={styles.card}>
        <View style={styles.busy}>
          <ActivityIndicator color={colors.accent} />
          <Text style={type.body}>Finding lines… {moves > 0 ? `${moves} of your moves chosen` : ''}</Text>
        </View>
        <Button title="Cancel" kind="secondary" onPress={onCancel} />
      </View>
    );
  }

  if (lines.length === 0) {
    return (
      <View style={styles.card}>
        <Text style={type.body}>Nothing to add: the opening book ends here.</Text>
        <Button title="Close" kind="secondary" onPress={onCancel} />
      </View>
    );
  }

  const chosen = lines.filter((_, i) => !left.has(i));
  const toggle = (i: number) =>
    setLeft((s) => {
      const next = new Set(s);
      if (!next.delete(i)) next.add(i);
      return next;
    });

  return (
    <View style={styles.card}>
      <Text style={type.callout}>Tap a line to see it on the board.</Text>
      {lines.map((l, i) => {
        const on = !left.has(i);
        return (
          <View key={i} style={[styles.row, i === open && styles.rowOpen]}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Add line ${i + 1}`}
              hitSlop={10}
              onPress={() => toggle(i)}
            >
              {on ? <Icon name={icons.check} size={22} color={colors.good} /> : <View style={styles.empty} />}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={{ flex: 1, opacity: on ? 1 : 0.5 }}
              onPress={() => {
                setOpen(i);
                onPreview(l);
              }}
            >
              {l.branch ? (
                <Text style={styles.branch}>
                  {moveLabel(l.branch.ply, l.entries[l.branch.ply - 1].san, true)} · {Math.round(l.branch.share * 100)}% of games
                </Text>
              ) : null}
              <Text style={styles.moves}>
                {l.entries
                  .slice(task.current.start.length)
                  // Keeps each move number on the same row as its move.
                  .map((e, k) => moveLabel(task.current.start.length + k + 1, e.san, k === 0).replace(' ', '\u00a0'))
                  .join(' ')}
              </Text>
            </Pressable>
          </View>
        );
      })}
      <View style={styles.buttons}>
        <Button title="Cancel" kind="secondary" style={styles.button} onPress={onCancel} />
        <Button
          title={`Add ${chosen.length} ${chosen.length === 1 ? 'line' : 'lines'}`}
          style={styles.button}
          disabled={chosen.length === 0}
          onPress={() => onAdd(chosen)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.md, padding: space.md, gap: space.md },
  busy: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, borderRadius: radius.sm },
  rowOpen: { backgroundColor: colors.cardAlt },
  empty: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.faint },
  branch: { color: colors.accent, fontSize: 13, fontWeight: '700', marginBottom: 2 },
  moves: { color: colors.text, fontSize: 14, lineHeight: 20 },
  buttons: { flexDirection: 'row', gap: space.sm },
  button: { flex: 1 },
});
