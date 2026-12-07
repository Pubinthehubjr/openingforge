import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Repertoire, ROOT_ID, moveLabel } from '../lib/repertoire';
import { colors } from '../theme';

interface Props {
  rep: Repertoire;
  currentId: string;
  onSelect: (id: string) => void;
}

/** Shows the whole repertoire as move text, with alternatives in brackets. Tap a move to go there. */
export function MoveTree({ rep, currentId, onSelect }: Props) {
  const root = rep.nodes[ROOT_ID];
  if (root.children.length === 0) {
    return <Text style={styles.empty}>Play a move on the board to start this repertoire.</Text>;
  }
  return (
    <View>
      <Text style={styles.text}>{renderLine(rep, root.children, 1, true, currentId, onSelect, 0)}</Text>
    </View>
  );
}

function renderLine(
  rep: Repertoire,
  children: string[],
  ply: number,
  forceNumber: boolean,
  currentId: string,
  onSelect: (id: string) => void,
  depth: number,
): React.ReactNode[] {
  if (children.length === 0) return [];
  const [mainId, ...altIds] = children;
  const main = rep.nodes[mainId];
  const out: React.ReactNode[] = [];
  out.push(moveToken(rep, mainId, ply, forceNumber, currentId, onSelect));
  for (const altId of altIds) {
    const alt = rep.nodes[altId];
    out.push(
      <Text key={'v' + altId} style={depth === 0 ? styles.variation : styles.subVariation}>
        {' ('}
        {moveToken(rep, altId, ply, true, currentId, onSelect, false)}
        {renderLine(rep, alt.children, ply + 1, false, currentId, onSelect, depth + 1)}
        {')'}
      </Text>,
    );
  }
  out.push(...renderLine(rep, main.children, ply + 1, altIds.length > 0, currentId, onSelect, depth));
  return out;
}

function moveToken(
  rep: Repertoire,
  id: string,
  ply: number,
  forceNumber: boolean,
  currentId: string,
  onSelect: (id: string) => void,
  leadingSpace = true,
) {
  const node = rep.nodes[id];
  const active = id === currentId;
  return (
    <Text key={id}>
      {leadingSpace ? ' ' : ''}
      <Text onPress={() => onSelect(id)} style={[styles.move, active && styles.active]}>
        {moveLabel(ply, node.san, forceNumber)}
      </Text>
      {node.comment ? <Text style={styles.comment}>{` {${node.comment}}`}</Text> : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: { color: colors.text, fontSize: 15, lineHeight: 24 },
  move: { color: colors.text, fontWeight: '600' },
  active: { backgroundColor: colors.accent, color: '#000' },
  variation: { color: colors.muted },
  subVariation: { color: colors.muted, fontStyle: 'italic' },
  comment: { color: colors.muted, fontStyle: 'italic', fontWeight: '400' },
  empty: { color: colors.muted },
});
