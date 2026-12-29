import type { Repertoire, Side } from './repertoire';
import { ROOT_ID, isUserMove, pathTo } from './repertoire';
import { positionKey } from './lichess';

/**
 * Checks the user's own moves with Stockfish. A move is judged by how much of the user's winning
 * chances it gives away compared with the engine's best move.
 *
 * The limits come from running the app's engine over known openings (Dec 2026): sound ones cost up to
 * about 4.5 points, the King's Gambit 7.6, the Englund and Latvian gambits about 10, blunders 30 or more.
 */
export const RISKY = 5;
export const MISTAKE = 8;
export const BLUNDER = 20;

export type Level = 'risky' | 'mistake' | 'blunder';

/** Every move is searched to FIRST_DEPTH; any that looks doubtful is searched again, deeper. */
export const FIRST_DEPTH = 15;
export const SECOND_DEPTH = 18;
const LOOK_AGAIN = 4;

/** Stockfish's verdict on a position, from White's point of view. */
export interface Verdict {
  cp?: number;
  mate?: number;
  /** The move it would play, and how it expects play to go on. */
  best: string;
  line: string[];
  /** The best few moves with their scores, best first, if more than one was asked for. */
  top?: { uci: string; cp?: number; mate?: number }[];
}

/**
 * Searches a position; with `only`, considers just that move, and with `moves`, scores that many of the best.
 * Null if another search took over.
 */
export type Evaluate = (fen: string, opts: { depth: number; only?: string; moves?: number }) => Promise<Verdict | null>;

export interface Check {
  /** The user's winning chances, 0 to 100, with the best move and with their own. */
  before: number;
  after: number;
  best: string;
  line: string[];
}

export function winningChances(v: Pick<Verdict, 'cp' | 'mate'>, side: Side): number {
  const white = v.mate !== undefined ? (v.mate > 0 ? 100 : 0) : 100 / (1 + Math.exp(-0.00368208 * (v.cp ?? 0)));
  return side === 'w' ? white : 100 - white;
}

export const lossOf = (c: Check) => Math.max(0, c.before - c.after);

export function levelOf(c: Check): Level | null {
  const loss = lossOf(c);
  return loss >= BLUNDER ? 'blunder' : loss >= MISTAKE ? 'mistake' : loss >= RISKY ? 'risky' : null;
}

export async function checkMove(evaluate: Evaluate, fen: string, uci: string, side: Side): Promise<Check | null> {
  const look = async (depth: number): Promise<Check | null> => {
    const top = await evaluate(fen, { depth });
    if (!top) return null;
    const before = winningChances(top, side);
    if (top.best === uci) return { before, after: before, best: uci, line: top.line };
    const mine = await evaluate(fen, { depth, only: uci });
    return mine && { before, after: winningChances(mine, side), best: top.best, line: top.line };
  };
  const first = await look(FIRST_DEPTH);
  return first && lossOf(first) >= LOOK_AGAIN ? look(SECOND_DEPTH) : first;
}

/** One of the user's moves. The same move from the same position can be saved on several lines. */
export interface MoveToCheck {
  key: string;
  side: Side;
  fen: string;
  uci: string;
  nodeIds: string[];
}

/** The user's moves to check, nearest the start first. */
export function movesToCheck(reps: Repertoire[]): MoveToCheck[] {
  const moves = new Map<string, MoveToCheck>();
  for (const rep of reps) {
    let level = [ROOT_ID];
    while (level.length) {
      const next: string[] = [];
      for (const id of level) {
        const node = rep.nodes[id];
        next.push(...node.children);
        if (!node.parentId || !isUserMove(rep, id)) continue;
        const { fen } = rep.nodes[node.parentId];
        const key = `${positionKey(fen)}:${node.uci}`;
        const seen = moves.get(key);
        if (seen) seen.nodeIds.push(id);
        else moves.set(key, { key, side: rep.side, fen, uci: node.uci, nodeIds: [id] });
      }
      level = next;
    }
  }
  return [...moves.values()];
}

export interface Mistake extends MoveToCheck {
  check: Check;
  level: Level;
  /** The line from the start, ending with the doubtful move. */
  sans: string[];
}

/** The doubtful moves among those checked so far, worst first. */
export function findMistakes(reps: Repertoire[], moves: MoveToCheck[], checks: Record<string, Check>): Mistake[] {
  return moves
    .flatMap((m): Mistake[] => {
      const check = checks[m.key];
      const level = check && levelOf(check);
      const rep = reps.find((r) => r.side === m.side);
      if (!level || !rep) return [];
      return [{ ...m, check, level, sans: pathTo(rep, m.nodeIds[0]).map((n) => n.san) }];
    })
    .sort((a, b) => lossOf(b.check) - lossOf(a.check));
}

/** How many saved moves go if these are removed: the moves themselves and everything after them. */
export function countWithin(rep: Repertoire, nodeIds: string[]): number {
  const seen = new Set<string>();
  const stack = [...nodeIds];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id) || !rep.nodes[id]) continue;
    seen.add(id);
    stack.push(...rep.nodes[id].children);
  }
  return seen.size;
}
