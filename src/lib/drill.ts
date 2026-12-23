import { leavesOf } from './groups';
import { Repertoire, isUserMove, pathTo } from './repertoire';
import { extendLine, isDue } from './srs';

/** One line of a drill: every move from the start to its end, as node ids. */
export interface DrillLine {
  path: string[];
  /** Moves before this one are played for the user, to reach the position being drilled. */
  from: number;
}

export function shuffled<T>(list: readonly T[], rand: () => number = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Every line in a repertoire (or an opening's view of one) that has a move for the user to play. */
export function allLines(rep: Repertoire): DrillLine[] {
  return leavesOf(rep)
    .map((leaf) => ({ path: pathTo(rep, leaf).map((n) => n.id), from: 0 }))
    .filter((l) => l.path.some((id) => isUserMove(rep, id)));
}

/** Enough of `lines` to meet every move that is due, each adding at least one that the others lack. */
export function dueLines(rep: Repertoire, lines: DrillLine[], now = Date.now()): DrillLine[] {
  const met = new Set<string>();
  return lines.filter((l) => {
    const due = l.path.filter((id) => isUserMove(rep, id) && isDue(rep.cards[id], now) && !met.has(id));
    due.forEach((id) => met.add(id));
    return due.length > 0;
  });
}

/** A line through each of these positions, starting there. Positions with no saved move are left out. */
export function linesThrough(rep: Repertoire, ids: string[]): DrillLine[] {
  return ids
    .filter((id) => rep.nodes[id]?.children.length)
    .map((id) => {
      const before = pathTo(rep, id).map((n) => n.id);
      return { path: [...before, ...extendLine(rep, id)], from: before.length };
    });
}

/**
 * For when the user plays another of their saved moves than the current line's: brings a later line that
 * has that move forward and puts the current one in its place, so no line is lost or repeated. Null if
 * no line with that move is left.
 */
export function swapIn(lines: DrillLine[], index: number, pos: number, moveId: string): DrillLine[] | null {
  const j = lines.findIndex((l, i) => i > index && l.path[pos] === moveId);
  if (j === -1) return null;
  const out = [...lines];
  [out[index], out[j]] = [out[j], out[index]];
  return out;
}
