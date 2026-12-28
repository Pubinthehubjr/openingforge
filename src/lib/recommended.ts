import { Chess } from 'chess.js';
import DATA from '../data/recommended.json';
import { savedAnswers } from '../book/autocomplete';
import { Group } from './groups';
import { positionKey } from './lichess';
import { MoveNode, ROOT_ID, Repertoire, START_FEN, Side, newCard, newId, pathTo } from './repertoire';

/**
 * Whole openings to add in one go. They are worked out by scripts/openings/recommended.mts from the opening
 * book, with every move for the user checked by Stockfish, and come with the app.
 */
export interface RecommendedOpening {
  id: string;
  name: string;
  side: Side;
  /** The moves (UCI) that make it this opening. */
  start: string;
  /** Lines (UCI) whose moves belong to the opening too, such as 2. Bf4 for the London. */
  core: string[];
  /** Each line after `start`, with the share of the opening's games that meet its rarest reply. */
  lines: [number, string][];
}

export const RECOMMENDED = DATA as unknown as RecommendedOpening[];

/** The sizes to choose from: the rarest reply to prepare for, as a share of the opening's games. */
export const SIZES = [
  { name: 'Essentials', min: 1 / 50 },
  { name: 'Full', min: 1 / 100 },
  { name: 'Deep', min: 0 },
] as const;

export const findRecommended = (id: string): RecommendedOpening | undefined => RECOMMENDED.find((o) => o.id === id);

const split = (line: string) => (line ? line.split(' ') : []);

export function linesOf(o: RecommendedOpening, min: number): string[][] {
  return o.lines.filter(([rarest]) => rarest >= min).map(([, line]) => [...split(o.start), ...split(line)]);
}

export interface PlannedMove {
  uci: string;
  san: string;
  fen: string;
  /** The saved move, if the repertoire has it. */
  savedId?: string;
  next: PlannedMove[];
}

export interface Plan {
  /** The moves to play, as a tree from the start of the game. */
  moves: PlannedMove[];
  /** Every line of the tree, in the same order. */
  lines: PlannedMove[][];
  /** How many of the lines have something new. */
  newLines: number;
  /** Positions where the user has another move saved, which is kept. */
  kept: number;
}

/**
 * How an opening fits into a repertoire. Where the user has another move of their own saved, theirs stays
 * and the opening's lines stop before it, except for the moves that make it this opening.
 */
export function planRecommended(rep: Repertoire, o: RecommendedOpening, min: number): Plan {
  const answers = savedAnswers(rep);
  const core = new Set([o.start, ...o.core].flatMap((line) => split(line).map((_, i, all) => all.slice(0, i + 1).join(' '))));
  const roots: PlannedMove[] = [];
  const clashes = new Set<string>();

  for (const line of linesOf(o, min)) {
    let siblings = roots;
    let savedId: string | undefined = ROOT_ID;
    let fen = START_FEN;
    /** The opponent's move just played, held back until the user has an answer to it. */
    let held: { move: PlannedMove; into: PlannedMove[] } | null = null;
    for (let i = 0; i < line.length; i++) {
      const uci = line[i];
      const mine = (i % 2 === 0) === (o.side === 'w');
      if (mine && !core.has(line.slice(0, i + 1).join(' '))) {
        const key = positionKey(fen);
        const saved = answers.get(key);
        if (saved && saved !== uci) {
          clashes.add(key);
          break;
        }
      }
      let move = siblings.find((m) => m.uci === uci);
      if (!move) {
        const chess = new Chess(fen);
        const { san } = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        const id: string | undefined = savedId && rep.nodes[savedId].children.find((c) => rep.nodes[c].uci === uci);
        move = { uci, san, fen: chess.fen(), savedId: id, next: [] };
        if (mine) {
          if (held) held.into.push(held.move);
          siblings.push(move);
        }
      }
      held = !mine && !siblings.includes(move) ? { move, into: siblings } : null;
      siblings = move.next;
      savedId = move.savedId;
      fen = move.fen;
    }
  }

  const lines: PlannedMove[][] = [];
  const walk = (moves: PlannedMove[], path: PlannedMove[]) => {
    if (moves.length === 0 && path.length > 0) lines.push(path);
    for (const m of moves) walk(m.next, [...path, m]);
  };
  walk(roots, []);
  return { moves: roots, lines, newLines: lines.filter((l) => l.some((m) => !m.savedId)).length, kept: clashes.size };
}

/** Adds a plan's moves to the repertoire it was made for. */
export function addRecommended(rep: Repertoire, plan: Plan, now = Date.now()): Repertoire {
  const nodes: Record<string, MoveNode> = { ...rep.nodes };
  const cards = { ...rep.cards };
  const add = (parentId: string, moves: PlannedMove[], mine: boolean) => {
    for (const m of moves) {
      let id = m.savedId;
      if (!id) {
        id = newId();
        nodes[id] = { id, parentId, san: m.san, uci: m.uci, fen: m.fen, children: [] };
        nodes[parentId] = { ...nodes[parentId], children: [...nodes[parentId].children, id] };
        if (mine) cards[id] = newCard(now);
      }
      add(id, m.next, !mine);
    }
  };
  add(ROOT_ID, plan.moves, rep.side === 'w');
  return { ...rep, nodes, cards, updatedAt: now };
}

/**
 * For a group with lines from recommended openings, how many of its other lines there are: the user would
 * lose those too by removing the group. 0 if none of its lines were recommended.
 */
export function ownLinesAmong(rep: Repertoire, group: Group): number {
  const known = new Set<string>();
  for (const o of RECOMMENDED) {
    if (o.side !== rep.side) continue;
    for (const line of linesOf(o, 0)) for (let i = split(o.start).length; i <= line.length; i++) known.add(line.slice(0, i).join(' '));
  }
  const own = group.leaves.filter((leaf) => !known.has(pathTo(rep, leaf).map((n) => n.uci).join(' '))).length;
  return own === group.leaves.length ? 0 : own;
}
