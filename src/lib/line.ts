import { Chess } from 'chess.js';
import { MoveInput, Repertoire, ROOT_ID, START_FEN, addMove, pathTo } from './repertoire';

/** One move on the line being shown in the editor. `savedId` is null until the line is saved. */
export interface LineEntry {
  san: string;
  uci: string;
  fen: string;
  savedId: string | null;
}

/**
 * The line the editor is showing: moves from the start position, and how far along it the board is.
 * Moves are only added to the repertoire when the line is saved.
 */
export interface EditorLine {
  entries: LineEntry[];
  /** Number of moves played to reach the board position. 0 is the start position. */
  cursor: number;
}

export const EMPTY_LINE: EditorLine = { entries: [], cursor: 0 };

export function lineToNode(rep: Repertoire, nodeId: string): EditorLine {
  const entries = pathTo(rep, nodeId).map((n) => ({ san: n.san, uci: n.uci, fen: n.fen, savedId: n.id }));
  return { entries, cursor: entries.length };
}

export function fenAt(line: EditorLine): string {
  return line.cursor === 0 ? START_FEN : line.entries[line.cursor - 1].fen;
}

/** The saved node for the board position, or null if the position is not saved yet. */
export function savedIdAt(line: EditorLine): string | null {
  return line.cursor === 0 ? ROOT_ID : line.entries[line.cursor - 1].savedId;
}

export function unsavedCount(line: EditorLine): number {
  return line.entries.filter((e) => !e.savedId).length;
}

/**
 * Plays a move at the board position. Playing the move that already comes next keeps the rest of the
 * line; any other move replaces it. Returns null for an illegal move.
 */
export function playOnLine(rep: Repertoire, line: EditorLine, move: MoveInput): EditorLine | null {
  const chess = new Chess(fenAt(line));
  let played;
  try {
    played = chess.move({ from: move.from, to: move.to, promotion: move.promotion ?? 'q' });
  } catch {
    return null;
  }
  const uci = played.from + played.to + (played.promotion ?? '');
  const next = line.entries[line.cursor];
  if (next && next.uci === uci) return { ...line, cursor: line.cursor + 1 };

  const parentId = savedIdAt(line);
  const existing = parentId ? rep.nodes[parentId]?.children.find((c) => rep.nodes[c]?.uci === uci) : undefined;
  const entry: LineEntry = { san: played.san, uci, fen: chess.fen(), savedId: existing ?? null };
  const entries = [...line.entries.slice(0, line.cursor), entry];
  // If the new move is already saved, show the saved continuation too, so ▶ can follow it.
  return { entries, cursor: entries.length };
}

/** Moves forward one move, following the saved main line once the shown line runs out. */
export function forward(rep: Repertoire, line: EditorLine): EditorLine {
  if (line.cursor < line.entries.length) return { ...line, cursor: line.cursor + 1 };
  const id = savedIdAt(line);
  const childId = id ? rep.nodes[id]?.children[0] : undefined;
  if (!childId) return line;
  const child = rep.nodes[childId];
  const entries = [...line.entries, { san: child.san, uci: child.uci, fen: child.fen, savedId: child.id }];
  return { entries, cursor: entries.length };
}

export function canGoForward(rep: Repertoire, line: EditorLine): boolean {
  if (line.cursor < line.entries.length) return true;
  const id = savedIdAt(line);
  return !!id && (rep.nodes[id]?.children.length ?? 0) > 0;
}

/** Goes to the end of the shown line, then on along the saved main line. */
export function toEnd(rep: Repertoire, line: EditorLine): EditorLine {
  let cur = { ...line, cursor: line.entries.length };
  for (let i = 0; i < 500 && canGoForward(rep, cur); i++) cur = forward(rep, cur);
  return cur;
}

/** Adds every move of the line to the repertoire. Existing moves are kept as they are. */
export function saveLine(rep: Repertoire, line: EditorLine, now = Date.now()): { rep: Repertoire; line: EditorLine } {
  let next = rep;
  let parentId = ROOT_ID;
  const entries: LineEntry[] = [];
  for (const e of line.entries) {
    const res = addMove(next, parentId, { from: e.uci.slice(0, 2), to: e.uci.slice(2, 4), promotion: e.uci[4] }, now);
    if (!res) break;
    next = res.rep;
    parentId = res.nodeId;
    entries.push({ ...e, savedId: res.nodeId });
  }
  return { rep: next, line: { entries, cursor: Math.min(line.cursor, entries.length) } };
}

/** Drops the unsaved moves, keeping the saved start of the line. */
export function discardUnsaved(line: EditorLine): EditorLine {
  const firstUnsaved = line.entries.findIndex((e) => !e.savedId);
  if (firstUnsaved === -1) return line;
  return { entries: line.entries.slice(0, firstUnsaved), cursor: Math.min(line.cursor, firstUnsaved) };
}
