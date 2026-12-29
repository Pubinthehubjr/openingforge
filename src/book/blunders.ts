import { Chess } from 'chess.js';
import type { Group } from '../lib/groups';
import { positionKey } from '../lib/lichess';
import { Evaluate, winningChances } from '../lib/mistakes';
import { cardOfLine } from '../lib/openings';
import { ROOT_ID, Repertoire, Side, pathTo, turnOf } from '../lib/repertoire';
import type { BookMove, Results } from './appBook';

/**
 * Finds the blunders people really make against an opening: moves from the opening book, checked with
 * Stockfish, that give the user a clear way to win something.
 */

type Lookup = (fen: string) => BookMove[] | null | undefined;

/** A move that might be a blunder, from a position on one of the user's lines. */
export interface Suspect {
  key: string;
  side: Side;
  /** The saved position it is played from. */
  nodeId: string;
  fen: string;
  uci: string;
  /** Games in the book with this move here, and the share of all games here. */
  games: number;
  share: number;
  /** How much likelier than usual it is to be a blunder, judging by how those games ended. */
  hint: number;
}

export interface Punishment {
  /** The moves that punish it, best first. */
  good: string[];
  /** The best one and how play goes on, in SAN. */
  line: string[];
  /** The user's winning chances after it, 0 to 100. */
  chances: number;
}

/** Fewer games than this could be one person's experiment. */
const MIN_GAMES = 50;
/** Results from few games are pulled towards the usual, as if this many ordinary ones had been added. */
const STEADY = 60;
/** What makes a blunder worth drilling: it costs this much of the opponent's winning chances... */
const MIN_LOSS = 15;
/** ...and leaves the user with at least this much. */
const MIN_CHANCES = 65;
/** A move this close to the best one punishes it too... */
const AS_GOOD = 5;
/** ...while the rest must be this much worse, or there would be nothing to find. */
const CLEAR = 8;
const QUICK_DEPTH = 12;
const SURE_DEPTH = 15;
const TOP = 3;

const scoreFor = (r: Results, side: Side) => ((side === 'w' ? r.white : r.black) + r.draws / 2) / r.games;

/**
 * The moves worth checking, the likeliest blunders first. Replies the user has prepared for are left out. Near
 * the start of a group's lines some would leave its opening: see staysIn.
 */
export function suspects(rep: Repertoire, lookup: Lookup, group?: Group): Suspect[] {
  const found = new Map<string, Suspect>();
  const visit = (id: string) => {
    const node = rep.nodes[id];
    if (!node || (group && !group.nodes.has(id) && id !== ROOT_ID)) return;
    for (const c of node.children) visit(c);
    if (turnOf(node.fen) === rep.side) return;
    const moves = lookup(node.fen);
    if (!moves) return;
    const games = moves.reduce((n, m) => n + m.all.games, 0);
    const usual = moves.reduce((n, m) => n + scoreFor(m.all, rep.side) * m.all.games, 0) / games;
    const at = positionKey(node.fen);
    const prepared = new Set(node.children.map((c) => rep.nodes[c].uci));
    for (const m of moves) {
      if (prepared.has(m.uci) || m.all.games < MIN_GAMES) continue;
      const key = `${at}:${m.uci}`;
      if (found.has(key)) continue;
      const hint = ((scoreFor(m.all, rep.side) - usual) * m.all.games) / (m.all.games + STEADY);
      found.set(key, { key, side: rep.side, nodeId: id, fen: node.fen, uci: m.uci, games: m.all.games, share: m.all.games / games, hint });
    }
  };
  visit(ROOT_ID);
  return [...found.values()].sort((a, b) => b.hint - a.hint);
}

/** Whether a move keeps the game in the group's opening. Slow, so ask it only of moves about to be used. */
export function staysIn(rep: Repertoire, s: Suspect, group: Group): boolean {
  const after = play(s.fen, s.uci);
  return !!after && cardOfLine([...pathTo(rep, s.nodeId).map((n) => n.fen), after], group.side) === group.name;
}

/** The position after a move, or null if it ends the game or can't be played. */
export function play(fen: string, uci: string): string | null {
  const chess = new Chess(fen);
  try {
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
  return chess.isGameOver() ? null : chess.fen();
}

/** How to punish a move, false if it is not such a blunder, or null if the engine was taken over. */
export async function punish(evaluate: Evaluate, s: Suspect): Promise<Punishment | false | null> {
  const after = play(s.fen, s.uci);
  if (!after) return false;
  const quick = await evaluate(after, { depth: QUICK_DEPTH });
  if (!quick) return null;
  if (winningChances(quick, s.side) < MIN_CHANCES) return false;
  const before = await evaluate(s.fen, { depth: SURE_DEPTH });
  if (!before) return null;
  if (winningChances(quick, s.side) - winningChances(before, s.side) < MIN_LOSS / 2) return false;
  const sure = await evaluate(after, { depth: SURE_DEPTH, moves: TOP });
  if (!sure) return null;
  const chances = winningChances(sure, s.side);
  if (chances < MIN_CHANCES || chances - winningChances(before, s.side) < MIN_LOSS) return false;
  const behind = (sure.top ?? []).map((m) => ({ uci: m.uci, by: chances - winningChances(m, s.side) }));
  const good = behind.filter((m) => m.by <= AS_GOOD).map((m) => m.uci);
  if (good.length === 0 || good.length === TOP || behind.some((m) => m.by > AS_GOOD && m.by < CLEAR)) return false;
  return { good, line: sure.line.slice(0, 5), chances };
}
