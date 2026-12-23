import { Chess } from 'chess.js';
import { Group, OTHER, SIDE_NAMES } from '../lib/groups';
import { cardOfLine, openingOfLine } from '../lib/openings';
import { ROOT_ID, Repertoire, pathTo, turnOf } from '../lib/repertoire';
import type { BookMove } from './appBook';
import type { Pool } from './bookView';

/**
 * A hole in a repertoire, found with the opening book:
 * - "reply": the opponent has a move here that you have not prepared, though you have prepared others;
 * - "yourMove": a line ends after the opponent's move, so you have no move ready.
 * A line that ends after your own move is taken as finished, not as a gap.
 */
export interface Gap {
  kind: 'reply' | 'yourMove';
  /** The position the gap is in. */
  nodeId: string;
  /** For "reply": the opponent's move you have not prepared. */
  uci?: string;
  /** The line from the start, in SAN, ending with the unprepared move for "reply". */
  sans: string[];
  /** Chance of meeting this in a game where you follow your lines, 0 to 1. */
  chance: number;
}

/**
 * A gap in a few words: its opening and the move to answer, such as "Queen's Gambit Accepted, 6.a6". If your
 * own move is missing, the move is the one before it: "Italian Game, after 3.Bc5". `both` is from playedAsBoth.
 */
export function gapTitle(rep: Repertoire, gap: Gap, both: Set<string>): string {
  const fens = pathTo(rep, gap.nodeId).map((n) => n.fen);
  if (gap.uci) {
    const chess = new Chess(rep.nodes[gap.nodeId].fen);
    chess.move({ from: gap.uci.slice(0, 2), to: gap.uci.slice(2, 4), promotion: gap.uci[4] });
    fens.push(chess.fen());
  }
  const opening = openingOfLine(fens, rep.side) ?? OTHER;
  const colour = both.has(cardOfLine(fens, rep.side) ?? OTHER) ? ` (${SIDE_NAMES[rep.side]})` : '';
  const move = `${Math.ceil(gap.sans.length / 2)}.${gap.sans[gap.sans.length - 1]}`;
  return `${opening}${colour}, ${gap.kind === 'reply' ? '' : 'after '}${move}`;
}

type Lookup = (fen: string) => BookMove[] | null | undefined;

/** Ignore anything rarer than this: about 1 game in 200. */
export const MIN_CHANCE = 0.005;

/**
 * The gaps in a repertoire, or in one of its opening groups, most likely first. Chances come from the
 * book, counting only the opponent's choices; nothing is reported past a position the book lacks.
 * For a group, an unprepared reply counts only if it stays in that opening.
 */
export function findGaps(
  rep: Repertoire,
  lookup: Lookup,
  group?: Group,
  pool: Pool = 'all',
  minChance = MIN_CHANCE,
): Gap[] {
  const inView = (id: string) => !group || group.nodes.has(id);
  const gaps: Gap[] = [];

  const visit = (id: string, chance: number) => {
    const node = rep.nodes[id];
    if (!node || chance < minChance) return;
    const children = node.children.filter(inView);

    if (turnOf(node.fen) === rep.side) {
      if (node.parentId && node.children.length === 0) {
        gaps.push({ kind: 'yourMove', nodeId: id, sans: pathTo(rep, id).map((n) => n.san), chance });
      }
      for (const c of children) visit(c, chance);
      return;
    }

    const moves = lookup(node.fen);
    if (!moves) return; // Too rare for the book: no chances below here.
    const games = moves.reduce((t, m) => t + m[pool].games, 0);
    if (games === 0) return;
    const share = (uci: string) => (moves.find((m) => m.uci === uci)?.[pool].games ?? 0) / games;

    for (const c of children) visit(c, chance * share(rep.nodes[c].uci));

    // Only where you have prepared some reply: a line ending after your move is finished.
    if (node.children.length === 0) return;
    const prepared = new Set(node.children.map((c) => rep.nodes[c].uci));
    let path: string[] | null = null;
    for (const m of moves) {
      const c = chance * (m[pool].games / games);
      if (prepared.has(m.uci) || c < minChance) continue;
      path ??= pathTo(rep, id).map((n) => n.fen);
      const chess = new Chess(node.fen);
      let san: string;
      try {
        san = chess.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] }).san;
      } catch {
        continue;
      }
      if (group) {
        if (cardOfLine([...path, chess.fen()], group.side) !== group.name) continue;
      }
      gaps.push({ kind: 'reply', nodeId: id, uci: m.uci, sans: [...pathTo(rep, id).map((n) => n.san), san], chance: c });
    }
  };

  visit(ROOT_ID, 1);
  return gaps.sort((a, b) => b.chance - a.chance);
}
