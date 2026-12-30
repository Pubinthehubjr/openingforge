import { Chess } from 'chess.js';

export type Side = 'w' | 'b';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const ROOT_ID = 'root';

/** One position in the repertoire tree, reached by playing `san` from its parent. */
export interface MoveNode {
  id: string;
  parentId: string | null;
  /** Empty for the root node. */
  san: string;
  uci: string;
  /** Position after the move. */
  fen: string;
  /** First child is the main line, the rest are alternatives. */
  children: string[];
  comment?: string;
}

/** Spaced repetition state for one of the user's own moves. */
export interface CardState {
  /** Epoch ms when the card should next be reviewed. */
  due: number;
  /** Days until next review after the last success. 0 means learning. */
  interval: number;
  ease: number;
  reps: number;
  lapses: number;
  /** After missing a well-known move: the interval it had, so that it need not start all over. */
  was?: number;
  /** For a move missed before: right answers in a row since, whether or not it was due. */
  rights?: number;
  lastReviewed?: number;
}

export interface Repertoire {
  id: string;
  name: string;
  /** The side the user plays in this repertoire. */
  side: Side;
  nodes: Record<string, MoveNode>;
  /** Keyed by the node id of the user's move. */
  cards: Record<string, CardState>;
  /** When each line was last drilled to its end (epoch ms), keyed by the id of its last move then. */
  trained?: Record<string, number>;
  createdAt: number;
  updatedAt: number;
}

export interface MoveInput {
  from: string;
  to: string;
  promotion?: string;
}

let counter = 0;
export function newId(prefix = 'n'): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function createRepertoire(name: string, side: Side, now = Date.now()): Repertoire {
  return {
    id: newId('r'),
    name,
    side,
    nodes: {
      [ROOT_ID]: { id: ROOT_ID, parentId: null, san: '', uci: '', fen: START_FEN, children: [] },
    },
    cards: {},
    createdAt: now,
    updatedAt: now,
  };
}

/** Side to move in a FEN. */
export function turnOf(fen: string): Side {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

/** Which side played the move that leads to this node. */
export function moverOf(rep: Repertoire, nodeId: string): Side | null {
  const node = rep.nodes[nodeId];
  if (!node || !node.parentId) return null;
  return turnOf(rep.nodes[node.parentId].fen);
}

export function isUserMove(rep: Repertoire, nodeId: string): boolean {
  return moverOf(rep, nodeId) === rep.side;
}

/**
 * Plays a move from `parentId`. If the move already exists, returns the existing node
 * and leaves the repertoire unchanged. Returns null for an illegal move.
 */
export function addMove(
  rep: Repertoire,
  parentId: string,
  move: MoveInput,
  now = Date.now(),
): { rep: Repertoire; nodeId: string } | null {
  const parent = rep.nodes[parentId];
  if (!parent) return null;
  const chess = new Chess(parent.fen);
  let played;
  try {
    played = chess.move({ from: move.from, to: move.to, promotion: move.promotion ?? 'q' });
  } catch {
    return null;
  }
  const uci = played.from + played.to + (played.promotion ?? '');
  const existing = parent.children.find((c) => rep.nodes[c]?.uci === uci);
  if (existing) return { rep, nodeId: existing };

  const id = newId();
  const node: MoveNode = { id, parentId, san: played.san, uci, fen: chess.fen(), children: [] };
  const nodes = {
    ...rep.nodes,
    [parentId]: { ...parent, children: [...parent.children, id] },
    [id]: node,
  };
  const cards = { ...rep.cards };
  if (turnOf(parent.fen) === rep.side) {
    cards[id] = newCard(now);
  }
  return { rep: { ...rep, nodes, cards, updatedAt: now }, nodeId: id };
}

export function newCard(now = Date.now()): CardState {
  return { due: now, interval: 0, ease: 2.5, reps: 0, lapses: 0 };
}

/** The drill dates of the moves still in `nodes`, to spread into a changed repertoire. */
export function keepTrained(rep: Repertoire, nodes: Record<string, MoveNode>): Pick<Repertoire, 'trained'> {
  if (!rep.trained) return {};
  return { trained: Object.fromEntries(Object.entries(rep.trained).filter(([id]) => nodes[id])) };
}

/** Removes a node and everything after it. The root cannot be deleted. */
export function deleteNode(rep: Repertoire, nodeId: string, now = Date.now()): Repertoire {
  const node = rep.nodes[nodeId];
  if (!node || !node.parentId) return rep;
  const nodes = { ...rep.nodes };
  const cards = { ...rep.cards };
  const stack = [nodeId];
  while (stack.length) {
    const id = stack.pop()!;
    const n = nodes[id];
    if (!n) continue;
    stack.push(...n.children);
    delete nodes[id];
    delete cards[id];
  }
  const parent = nodes[node.parentId];
  nodes[node.parentId] = { ...parent, children: parent.children.filter((c) => c !== nodeId) };
  return { ...rep, nodes, cards, ...keepTrained(rep, nodes), updatedAt: now };
}

/** Moves a node to the front of its siblings so it becomes the main line. */
export function promoteNode(rep: Repertoire, nodeId: string, now = Date.now()): Repertoire {
  const node = rep.nodes[nodeId];
  if (!node || !node.parentId) return rep;
  const parent = rep.nodes[node.parentId];
  const children = [nodeId, ...parent.children.filter((c) => c !== nodeId)];
  return { ...rep, nodes: { ...rep.nodes, [parent.id]: { ...parent, children } }, updatedAt: now };
}

export function setComment(rep: Repertoire, nodeId: string, comment: string, now = Date.now()): Repertoire {
  const node = rep.nodes[nodeId];
  if (!node) return rep;
  const trimmed = comment.trim();
  return {
    ...rep,
    nodes: { ...rep.nodes, [nodeId]: { ...node, comment: trimmed || undefined } },
    updatedAt: now,
  };
}

/** Nodes from the first move to `nodeId` (excludes the root). */
export function pathTo(rep: Repertoire, nodeId: string): MoveNode[] {
  const path: MoveNode[] = [];
  let cur: MoveNode | undefined = rep.nodes[nodeId];
  while (cur && cur.parentId) {
    path.push(cur);
    cur = rep.nodes[cur.parentId];
  }
  return path.reverse();
}

/** Ply number of a node: 1 for White's first move. */
export function plyOf(rep: Repertoire, nodeId: string): number {
  return pathTo(rep, nodeId).length;
}

export function moveLabel(ply: number, san: string, forceNumber = false): string {
  const num = Math.ceil(ply / 2);
  if (ply % 2 === 1) return `${num}. ${san}`;
  return forceNumber ? `${num}... ${san}` : san;
}

/** Imports the main line of a PGN into the tree, merging with existing moves. */
export function importPgn(
  rep: Repertoire,
  pgn: string,
  now = Date.now(),
): { rep: Repertoire; added: number; lastNodeId: string } {
  const chess = new Chess();
  chess.loadPgn(stripVariations(pgn));
  const moves = chess.history({ verbose: true });
  let cur = ROOT_ID;
  let added = 0;
  let next = rep;
  for (const m of moves) {
    const before = Object.keys(next.nodes).length;
    const res = addMove(next, cur, { from: m.from, to: m.to, promotion: m.promotion }, now);
    if (!res) break;
    if (Object.keys(res.rep.nodes).length > before) added++;
    next = res.rep;
    cur = res.nodeId;
  }
  return { rep: next, added, lastNodeId: cur };
}

/** Removes ( ... ) variations and { ... } comments so only the main line remains. */
export function stripVariations(pgn: string): string {
  let out = '';
  let depth = 0;
  let inComment = false;
  for (const ch of pgn) {
    if (inComment) {
      if (ch === '}') inComment = false;
      continue;
    }
    if (ch === '{') {
      inComment = true;
      continue;
    }
    if (ch === '(') {
      depth++;
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0) out += ch;
  }
  return out;
}

/** Exports the whole tree as PGN, with alternatives as variations. */
export function exportPgn(rep: Repertoire): string {
  const header = `[Event "${rep.name.replace(/"/g, "'")}"]\n[Site "OpeningForge"]\n[Result "*"]\n\n`;
  const root = rep.nodes[ROOT_ID];
  const body = writeLine(rep, root.children, 1, true);
  return header + (body ? body + ' *' : '*');
}

function writeLine(rep: Repertoire, children: string[], ply: number, forceNumber: boolean): string {
  if (children.length === 0) return '';
  const [main, ...alts] = children.map((c) => rep.nodes[c]);
  const parts: string[] = [];
  parts.push(moveLabel(ply, main.san, forceNumber));
  if (main.comment) parts.push(`{ ${main.comment.replace(/[{}]/g, '')} }`);
  for (const alt of alts) {
    let s = '(' + moveLabel(ply, alt.san, true);
    if (alt.comment) s += ` { ${alt.comment.replace(/[{}]/g, '')} }`;
    const rest = writeLine(rep, alt.children, ply + 1, false);
    s += (rest ? ' ' + rest : '') + ')';
    parts.push(s);
  }
  const rest = writeLine(rep, main.children, ply + 1, alts.length > 0 || !!main.comment);
  if (rest) parts.push(rest);
  return parts.join(' ');
}

export function countUserMoves(rep: Repertoire): number {
  return Object.keys(rep.cards).length;
}
