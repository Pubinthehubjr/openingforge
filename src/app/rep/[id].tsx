import { Chess } from 'chess.js';
import { Stack, useLocalSearchParams, usePreventRemove } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PathStep } from '../../book/bookView';
import { addCompleted } from '../../book/autocomplete';
import { useBookState } from '../../book/bookStore';
import { AutocompleteCard } from '../../components/AutocompleteCard';
import { Arrow, Board, uciToMove } from '../../components/Board';
import { BookPanel } from '../../components/BookPanel';
import { headerRight } from '../../components/headerRight';
import { LockableScrollView } from '../../components/ScrollLock';
import { Button, HelpButton, Icon, IconName, icons } from '../../components/ui';
import { EvalBar } from '../../components/EvalBar';
import { EnginePanel } from '../../components/EnginePanel';
import { MoveTree } from '../../components/MoveTree';
import { Analysis } from '../../engine/EngineProvider';
import { SIDE_IDS, SIDE_NAMES, findGroup, groupStart, groupViewWith, openingTitle, parseKey, playedAsBoth } from '../../lib/groups';
import { cardOfLine, lineOpening } from '../../lib/openings';
import {
  EMPTY_LINE,
  EditorLine,
  canGoForward,
  discardUnsaved,
  fenAt,
  forward,
  lineToNode,
  playOnLine,
  saveLine,
  savedIdAt,
  toEnd,
  unsavedCount,
} from '../../lib/line';
import {
  MoveInput,
  Repertoire,
  START_FEN,
  deleteNode,
  moveLabel,
  exportPgn,
  importPgn,
  isUserMove,
  promoteNode,
  setComment,
} from '../../lib/repertoire';
import { useRepertoires } from '../../lib/store';
import { useTimed } from '../../lib/trainingService';
import { colors } from '../../theme';

/** Width of the evaluation bar beside the board. */
const EVAL_BAR = 20;

export default function RepertoireEditor() {
  useTimed('repertoire');
  // `at` (a move's node id) and `play` (a move, as UCI) open the editor there, as the Gaps list does.
  // `all` is set when looking through every line of one side, rather than adding a new one.
  const { id, at, play: playAt, all } = useLocalSearchParams<{ id: string; at?: string; play?: string; all?: string }>();
  const { get, update, loaded, repertoires } = useRepertoires();
  const both = useMemo(() => playedAsBoth(repertoires), [repertoires]);
  // "w" or "b" is a new line from the start; "w:Italian Game" opens that opening's lines.
  const key = parseKey(id ?? '');
  const rep = key ? get(SIDE_IDS[key.side]) : undefined;
  const group = useMemo(() => (rep && key?.name ? findGroup(rep, key.name) : undefined), [rep, key?.name]);
  const { width } = useWindowDimensions();
  const boardSize = Math.min(width - EVAL_BAR, 520);

  const [line, setLine] = useState<EditorLine>(EMPTY_LINE);
  // While Autocomplete works, the board shows the line being looked over instead of the one being edited.
  const [completing, setCompleting] = useState(false);
  const [preview, setPreview] = useState<EditorLine | null>(null);
  const bookReady = useBookState().kind === 'ready';
  const [flipped, setFlipped] = useState(false);
  const [engineOn, setEngineOn] = useState(true);
  const [score, setScore] = useState<{ cp?: number; mate?: number } | null>(null);
  const [dialog, setDialog] = useState<null | 'comment' | 'import'>(null);
  const [draft, setDraft] = useState('');

  // Open a group where its lines part ways, once the repertoires have loaded.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !loaded || !rep) return;
    opened.current = true;
    if (at && rep.nodes[at]) {
      const l = lineToNode(rep, at);
      const m = playAt ? playOnLine(rep, l, { ...uciToMove(playAt), promotion: playAt[4] }) : null;
      setLine(m ?? l);
    } else if (group) setLine(lineToNode(rep, groupStart(rep, group)));
  }, [loaded, rep, group, at, playAt]);

  const shown = preview ?? line;
  const setShown = preview ? setPreview : setLine;
  const step = (fn: (l: EditorLine) => EditorLine) => setShown((l: EditorLine | null) => (l ? fn(l) : l) as EditorLine);
  const fen = fenAt(shown);
  const savedId = savedIdAt(line);
  const node = savedId ? rep?.nodes[savedId] : undefined;
  const unsaved = unsavedCount(line);

  const onAnalysis = useCallback((a: Analysis | null) => {
    // Between moves the bar keeps the last evaluation until the new one arrives.
    if (a?.lines[0]) setScore(a.lines[0]);
    else if (a?.done) setScore(finalScore(a.fen));
  }, []);

  const save = useCallback(() => {
    if (!rep) return;
    const res = saveLine(rep, line);
    update(rep.id, () => res.rep);
    setLine(res.line);
  }, [rep, line, update]);

  /**
   * Runs `next` unless it would throw away unsaved moves, in which case it asks first.
   * Saving first keeps the old line in the repertoire, then `next` runs on the saved repertoire.
   */
  const guardUnsaved = useCallback(
    (lost: number, next: (r: Repertoire, l: EditorLine) => EditorLine) => {
      if (!rep) return;
      if (lost === 0) {
        setLine((l) => next(rep, l));
        return;
      }
      Alert.alert('Save the line first?', `${lost} unsaved ${lost === 1 ? 'move' : 'moves'} would be lost.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: () => setLine((l) => next(rep, l)) },
        {
          text: 'Save',
          onPress: () => {
            const res = saveLine(rep, line);
            update(rep.id, () => res.rep);
            setLine(next(res.rep, res.line));
          },
        },
      ]);
    },
    [rep, line, update],
  );

  const play = useCallback(
    (move: MoveInput) => {
      if (!rep) return;
      const result = playOnLine(rep, line, move);
      if (!result) return;
      // Unsaved moves after the board position are replaced unless the same move was played.
      const lost = result.entries === line.entries ? 0 : line.entries.slice(line.cursor).filter((e) => !e.savedId).length;
      guardUnsaved(lost, (r, l) => playOnLine(r, l, move) ?? l);
    },
    [rep, line, guardUnsaved],
  );


  // Ask before leaving the screen with moves that are not saved.
  usePreventRemove(unsaved > 0, ({ repeat }) => {
    Alert.alert('Save this line?', `You have ${unsaved} unsaved ${unsaved === 1 ? 'move' : 'moves'}.`, [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: repeat },
      {
        text: 'Save',
        onPress: () => {
          save();
          repeat();
        },
      },
    ]);
  });

  // The opening of the line on the board, named as you play.
  const opening = useMemo(() => lineOpening(shown.entries.slice(0, shown.cursor).map((e) => e.fen)), [shown]);
  const card = key ? cardOfLine(line.entries.slice(0, line.cursor).map((e) => e.fen), key.side) : undefined;
  // The move list shows this opening's lines, plus the line being edited.
  const treeRep = useMemo(() => {
    if (!rep || !group) return rep;
    const onLine = line.entries.map((e) => e.savedId).filter((x): x is string => !!x);
    return groupViewWith(rep, group, onLine);
  }, [rep, group, line]);

  const current = shown.cursor > 0 ? shown.entries[shown.cursor - 1] : null;
  const lastMove = useMemo(() => (current ? uciToMove(current.uci) : null), [current]);
  // The line from the start to the board position, for the opening book.
  const bookPath = useMemo((): PathStep[] => {
    const fens = [START_FEN, ...line.entries.slice(0, line.cursor).map((e) => e.fen)];
    return fens.map((f, i) => ({ fen: f, uci: line.entries[i]?.uci && i < line.cursor ? line.entries[i].uci : undefined }));
  }, [line]);

  if (!rep || !treeRep) {
    return (
      <View style={styles.screen}>
        <Text style={styles.muted}>This repertoire no longer exists.</Text>
      </View>
    );
  }

  const name = card ?? group?.name;
  const orientation = flipped ? (rep.side === 'w' ? 'b' : 'w') : rep.side;
  const parentId = node?.parentId ?? null;
  const goTo = (id: string) => guardUnsaved(unsaved, (r) => lineToNode(r, id));
  const back = () => step((l) => ({ ...l, cursor: Math.max(0, l.cursor - 1) }));
  const stopCompleting = () => {
    setCompleting(false);
    setPreview(null);
  };

  const removeCurrent = () => {
    if (!node || !parentId) return;
    Alert.alert('Delete move?', `${node.san} and every move after it will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          update(rep.id, (r) => deleteNode(r, node.id));
          setLine(lineToNode(rep, parentId));
        },
      },
    ]);
  };

  const siblings = node && parentId ? rep.nodes[parentId].children : [];
  const isMain = !!node && siblings[0] === node.id;
  const yourMove = node && parentId ? isUserMove(rep, node.id) : false;
  const userAlternatives =
    !!node && node.children.length > 1 && node.children.every((c) => isUserMove(rep, c));
  const firstUnsaved = line.entries.findIndex((e) => !e.savedId);
  const known = new Set((savedId ? rep.nodes[savedId]?.children ?? [] : []).map((c) => rep.nodes[c]?.uci));
  // An arrow for each move saved here.
  const arrows = [...known].filter((u): u is string => !!u).map((u): Arrow => ({ ...uciToMove(u), color: colors.savedArrow, subtle: true }));
  const playUci = (uci: string) => play({ ...uciToMove(uci), promotion: uci[4] });

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen
        options={{
          title: name ? openingTitle(name, rep.side, both) : all ? `All ${SIDE_NAMES[rep.side]} lines` : `New ${SIDE_NAMES[rep.side]} line`,
          ...headerRight(
            <View style={styles.header}>
              <HelpButton page="rep/[id]" />
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: unsaved === 0 || completing }}
                disabled={unsaved === 0 || completing}
                onPress={save}
                hitSlop={8}
              >
                <Text style={[styles.save, (unsaved === 0 || completing) && { color: colors.faint }]}>Save</Text>
              </Pressable>
            </View>
          ),
        }}
      />
      <LockableScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
          <EvalBar score={engineOn && !completing ? score : null} width={EVAL_BAR} height={boardSize} orientation={orientation} />
          <Board
            fen={fen}
            size={boardSize}
            orientation={orientation}
            onMove={completing ? undefined : play}
            lastMove={lastMove}
            arrows={completing ? undefined : arrows}
          />
        </View>

        <Text style={styles.opening} numberOfLines={1}>
          {opening ?? (line.cursor === 0 ? `${SIDE_NAMES[rep.side]} · play the first move` : 'No opening name yet')}
        </Text>

        <View style={styles.controls}>
          <Ctrl icon={icons.first} label="Start of the line" onPress={() => step((l) => ({ ...l, cursor: 0 }))} disabled={shown.cursor === 0} />
          <Ctrl icon={icons.back} label="Back one move" onPress={back} disabled={shown.cursor === 0} />
          <Ctrl icon={icons.chevron} label="Forward one move" onPress={() => step((l) => forward(rep, l))} disabled={!canGoForward(rep, shown)} />
          <Ctrl icon={icons.last} label="End of the line" onPress={() => step((l) => toEnd(rep, l))} disabled={!canGoForward(rep, shown)} />
          <Ctrl icon={icons.flip} label="Flip the board" onPress={() => setFlipped((f) => !f)} />
        </View>

        {completing ? (
          <View style={styles.section}>
            <AutocompleteCard
              rep={rep}
              start={line.entries.slice(0, line.cursor)}
              onPreview={(l) => setPreview({ entries: l.entries, cursor: l.entries.length })}
              onCancel={stopCompleting}
              onAdd={(chosen) => {
                const res = addCompleted(rep, line, chosen);
                update(rep.id, () => res.rep);
                setLine(res.line);
                stopCompleting();
                Alert.alert(`${chosen.length} ${chosen.length === 1 ? 'line' : 'lines'} added`, 'Ready to train.');
              }}
            />
          </View>
        ) : (
          <>
            {bookReady && line.cursor > 0 ? (
              <Button title="Autocomplete from this position" kind="secondary" icon={icons.complete} style={styles.section} onPress={() => setCompleting(true)} />
            ) : null}
            <View style={styles.section}>
              <BookPanel path={bookPath} userSide={rep.side} known={known} onPlay={playUci} />
            </View>

            <View style={styles.section}>
              <EnginePanel
                fen={fen}
                enabled={engineOn}
                onToggle={() => setEngineOn((v) => !v)}
                onAnalysis={onAnalysis}
                hideBar
                onPlayLine={playUci}
              />
            </View>

            {unsaved > 0 ? (
              <View style={[styles.section, styles.saveBar]}>
                <Text style={styles.saveText}>
                  {unsaved} unsaved {unsaved === 1 ? 'move' : 'moves'} · tap Save at the top to keep {unsaved === 1 ? 'it' : 'them'}
                </Text>
                <Small label="Discard" onPress={() => setLine((l) => discardUnsaved(l))} />
              </View>
            ) : null}

            {node && parentId ? (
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
              <MoveTree rep={treeRep} currentId={savedId ?? ''} onSelect={goTo} />
              {firstUnsaved !== -1 ? (
                <Text style={styles.unsavedLine}>
                  Unsaved:{' '}
                  {line.entries.slice(firstUnsaved).map((e, i) => {
                    const ply = firstUnsaved + i + 1;
                    return (
                      <Text
                        key={ply}
                        onPress={() => setLine((l) => ({ ...l, cursor: ply }))}
                        style={ply === line.cursor ? styles.unsavedActive : undefined}
                      >
                        {moveLabel(ply, e.san, i === 0)}{' '}
                      </Text>
                    );
                  })}
                </Text>
              ) : null}
            </View>

            <View style={[styles.section, styles.row]}>
              <Small
                label="Import PGN"
                onPress={() => {
                  setDraft('');
                  setDialog('import');
                }}
              />
              <Small label="Export PGN" onPress={() => Share.share({ message: exportPgn(treeRep) })} />
            </View>
          </>
        )}
      </LockableScrollView>

      <Modal visible={dialog !== null} transparent animationType="fade" onRequestClose={() => setDialog(null)}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>{dialog === 'comment' ? `Note on ${node?.san ?? ''}` : 'Import PGN'}</Text>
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
                    if (node) update(rep.id, (r) => setComment(r, node.id, draft));
                  } else {
                    try {
                      const res = importPgn(rep, draft);
                      update(rep.id, () => res.rep);
                      setLine(lineToNode(res.rep, res.lastNodeId));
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

/** The evaluation once the game is over: a win for whoever gave mate, otherwise level. */
function finalScore(fen: string): { cp?: number; mate?: number } {
  if (!new Chess(fen).isCheckmate()) return { cp: 0 };
  return { cp: fen.split(' ')[1] === 'w' ? -10000 : 10000 };
}

function Ctrl({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} style={[styles.ctrl, disabled && { opacity: 0.35 }]}>
      <Icon name={icon} size={18} color={colors.text} />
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
  opening: { color: colors.muted, fontSize: 13, textAlign: 'center', marginTop: 8, marginHorizontal: 12 },
  controls: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 8, paddingHorizontal: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  ctrl: { backgroundColor: colors.card, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 16 },
  section: { marginHorizontal: 12, marginTop: 10 },
  card: { backgroundColor: colors.card, borderRadius: 10, padding: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  muted: { color: colors.muted, fontSize: 14 },
  strong: { color: colors.text, fontWeight: '700' },
  warn: { color: colors.accent, fontSize: 13 },
  saveBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.card,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  save: { color: colors.accent, fontWeight: '700', fontSize: 16, paddingHorizontal: 6 },
  saveText: { color: colors.text, fontWeight: '600', flex: 1 },
  unsavedLine: { color: colors.accent, fontStyle: 'italic', marginTop: 8, fontSize: 15, lineHeight: 24 },
  unsavedActive: { backgroundColor: colors.accent, color: '#000' },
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
