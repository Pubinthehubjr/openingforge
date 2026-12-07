import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Arrow, Board, uciToMove } from '../../components/Board';
import { EnginePanel } from '../../components/EnginePanel';
import { MoveTree } from '../../components/MoveTree';
import { Analysis } from '../../engine/EngineProvider';
import {
  MoveInput,
  ROOT_ID,
  addMove,
  deleteNode,
  exportPgn,
  importPgn,
  isUserMove,
  promoteNode,
  setComment,
} from '../../lib/repertoire';
import { useRepertoires } from '../../lib/store';
import { colors } from '../../theme';

export default function RepertoireEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { get, update } = useRepertoires();
  const rep = get(id);
  const { width } = useWindowDimensions();
  const boardSize = Math.min(width, 520);

  const [currentId, setCurrentId] = useState(ROOT_ID);
  const [flipped, setFlipped] = useState(false);
  const [engineOn, setEngineOn] = useState(true);
  const [bestArrow, setBestArrow] = useState<Arrow | null>(null);
  const [dialog, setDialog] = useState<null | 'comment' | 'import'>(null);
  const [draft, setDraft] = useState('');

  const node = rep?.nodes[currentId] ?? rep?.nodes[ROOT_ID];

  const onAnalysis = useCallback((a: Analysis | null) => {
    const uci = a?.lines[0]?.pvUci[0];
    setBestArrow(uci ? { ...uciToMove(uci) } : null);
  }, []);

  const play = useCallback(
    (move: MoveInput) => {
      if (!rep || !node) return;
      const res = addMove(rep, node.id, move);
      if (!res) return;
      if (res.rep !== rep) update(rep.id, () => res.rep);
      setCurrentId(res.nodeId);
    },
    [rep, node, update],
  );

  const lastMove = useMemo(() => (node && node.uci ? uciToMove(node.uci) : null), [node]);

  if (!rep || !node) {
    return (
      <View style={styles.screen}>
        <Text style={styles.muted}>This repertoire no longer exists.</Text>
      </View>
    );
  }

  const orientation = flipped ? (rep.side === 'w' ? 'b' : 'w') : rep.side;
  const parentId = node.parentId;

  const goForward = () => {
    if (node.children[0]) setCurrentId(node.children[0]);
  };
  const goEnd = () => {
    let cur = node;
    while (cur.children[0]) cur = rep.nodes[cur.children[0]];
    setCurrentId(cur.id);
  };

  const removeCurrent = () => {
    if (!parentId) return;
    Alert.alert('Delete move?', `${node.san} and every move after it will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          update(rep.id, (r) => deleteNode(r, node.id));
          setCurrentId(parentId);
        },
      },
    ]);
  };

  const siblings = parentId ? rep.nodes[parentId].children : [];
  const isMain = siblings[0] === node.id;
  const yourMove = parentId ? isUserMove(rep, node.id) : false;
  const userAlternatives = node.children.length > 1 && node.children.every((c) => isUserMove(rep, c));

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen
        options={{
          title: rep.name,
          headerRight: () => (
            <Pressable onPress={() => router.push(`/drill/${rep.id}`)} hitSlop={8}>
              <Text style={{ color: colors.accent, fontWeight: '700' }}>Drill</Text>
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={{ alignItems: 'center' }}>
          <Board
            fen={node.fen}
            size={boardSize}
            orientation={orientation}
            onMove={play}
            lastMove={lastMove}
            arrows={engineOn && bestArrow ? [bestArrow] : []}
          />
        </View>

        <View style={styles.controls}>
          <Ctrl label="⏮" onPress={() => setCurrentId(ROOT_ID)} disabled={!parentId} />
          <Ctrl label="◀" onPress={() => parentId && setCurrentId(parentId)} disabled={!parentId} />
          <Ctrl label="▶" onPress={goForward} disabled={node.children.length === 0} />
          <Ctrl label="⏭" onPress={goEnd} disabled={node.children.length === 0} />
          <Ctrl label="⇅" onPress={() => setFlipped((f) => !f)} />
        </View>

        <View style={styles.section}>
          <EnginePanel
            fen={node.fen}
            enabled={engineOn}
            onToggle={() => setEngineOn((v) => !v)}
            onAnalysis={onAnalysis}
            onPlayLine={(uci) => play({ ...uciToMove(uci), promotion: uci[4] })}
          />
        </View>

        {parentId ? (
          <View style={[styles.section, styles.row]}>
            <Text style={[styles.muted, { flex: 1 }]}>
              {yourMove ? 'Your move' : "Opponent's move"}: <Text style={styles.strong}>{node.san}</Text>
            </Text>
            {!isMain ? <Small label="Make main line" onPress={() => update(rep.id, (r) => promoteNode(r, node.id))} /> : null}
            <Small
              label={node.comment ? 'Edit note' : 'Add note'}
              onPress={() => {
                setDraft(node.comment ?? '');
                setDialog('comment');
              }}
            />
            <Small label="Delete" danger onPress={removeCurrent} />
          </View>
        ) : null}
        {userAlternatives ? (
          <Text style={[styles.section, styles.warn]}>
            You have {node.children.length} different moves of your own here. Drills accept any of them.
          </Text>
        ) : null}

        <View style={[styles.section, styles.card]}>
          <MoveTree rep={rep} currentId={currentId} onSelect={setCurrentId} />
        </View>

        <View style={[styles.section, styles.row]}>
          <Small
            label="Import PGN"
            onPress={() => {
              setDraft('');
              setDialog('import');
            }}
          />
          <Small label="Export PGN" onPress={() => Share.share({ message: exportPgn(rep) })} />
        </View>
      </ScrollView>

      <Modal visible={dialog !== null} transparent animationType="fade" onRequestClose={() => setDialog(null)}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>{dialog === 'comment' ? `Note on ${node.san}` : 'Import PGN'}</Text>
            {dialog === 'import' ? (
              <Text style={styles.muted}>
                Paste a game or line. Its main line is added to this repertoire, and moves you already have are
                kept. Import more lines to add branches.
              </Text>
            ) : null}
            <TextInput
              value={draft}
              onChangeText={setDraft}
              multiline
              style={styles.input}
              placeholder={dialog === 'comment' ? 'Why this move, plans, traps…' : '1. e4 e5 2. Nf3 Nc6 3. Bc4'}
              placeholderTextColor={colors.muted}
              autoFocus
            />
            <View style={styles.row}>
              <Small label="Cancel" onPress={() => setDialog(null)} />
              <Small
                label="Save"
                primary
                onPress={() => {
                  if (dialog === 'comment') {
                    update(rep.id, (r) => setComment(r, node.id, draft));
                  } else {
                    try {
                      const res = importPgn(rep, draft);
                      update(rep.id, () => res.rep);
                      setCurrentId(res.lastNodeId);
                      Alert.alert('Imported', `${res.added} new ${res.added === 1 ? 'move' : 'moves'} added.`);
                    } catch (e) {
                      Alert.alert('Could not read that PGN', String((e as Error).message ?? e));
                      return;
                    }
                  }
                  setDialog(null);
                }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function Ctrl({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.ctrl, disabled && { opacity: 0.35 }]}>
      <Text style={styles.ctrlText}>{label}</Text>
    </Pressable>
  );
}

function Small({
  label,
  onPress,
  danger,
  primary,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  primary?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.small, danger && { backgroundColor: colors.bad }, primary && { backgroundColor: colors.accent }]}
    >
      <Text style={[styles.smallText, primary && { color: '#000' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  controls: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 8, paddingHorizontal: 12 },
  ctrl: { backgroundColor: colors.card, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 16 },
  ctrlText: { color: colors.text, fontSize: 18 },
  section: { marginHorizontal: 12, marginTop: 10 },
  card: { backgroundColor: colors.card, borderRadius: 10, padding: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  muted: { color: colors.muted, fontSize: 14 },
  strong: { color: colors.text, fontWeight: '700' },
  warn: { color: colors.accent, fontSize: 13 },
  small: { backgroundColor: colors.cardAlt, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12 },
  smallText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: colors.card, borderRadius: 14, padding: 18, gap: 10 },
  dialogTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  input: {
    backgroundColor: colors.bg,
    color: colors.text,
    borderRadius: 8,
    padding: 12,
    minHeight: 100,
    textAlignVertical: 'top',
    fontSize: 15,
  },
});
