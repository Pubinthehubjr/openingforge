import type { DrillLine } from './drill';
import { lineOpening, openingOfLine } from './openings';
import { CardState, Repertoire, Side, isUserMove, moveLabel, pathTo } from './repertoire';

/** Missed at least this often, a move is a trouble spot... */
const MISSES = 2;
/** ...until it has been played right this many times in a row. */
const RIGHTS = 3;
/** A drill of trouble spots takes this many, the most missed first. */
export const TROUBLE_DRILL = 10;
/** How many moves before the spot the drill starts, to show where it is. */
const LEAD_IN = 4;

export interface TroubleSpot {
  side: Side;
  /** The user's move that keeps going wrong. */
  nodeId: string;
  misses: number;
}

/** Right answers in a row. Cards from before these were counted only know their correct reviews. */
export const rightsInARow = (c: CardState) => c.rights ?? c.reps;

/** The moves the user keeps missing, the most missed first. */
export function troubleSpots(reps: Repertoire[]): TroubleSpot[] {
  return reps
    .flatMap((rep) =>
      Object.entries(rep.cards)
        .filter(([id, c]) => rep.nodes[id] && isUserMove(rep, id) && c.lapses >= MISSES && rightsInARow(c) < RIGHTS)
        .map(([nodeId, c]) => ({ side: rep.side, nodeId, misses: c.lapses })),
    )
    .sort((a, b) => b.misses - a.misses);
}

/** Drill lines that lead up to each of these spots and end with its move. */
export function spotLines(reps: Repertoire[], spots: Pick<TroubleSpot, 'side' | 'nodeId'>[]): DrillLine[] {
  return spots.map(({ side, nodeId }) => {
    const path = pathTo(reps.find((r) => r.side === side)!, nodeId).map((n) => n.id);
    return { side, path, from: path.length - 1, start: Math.max(0, path.length - 1 - LEAD_IN) };
  });
}

/** A drill of the most missed spots. */
export const troubleLines = (reps: Repertoire[], max = TROUBLE_DRILL): DrillLine[] => spotLines(reps, troubleSpots(reps).slice(0, max));

/** A spot in a few words, such as "Italian Game, 4. c3". */
export function troubleTitle(rep: Repertoire, spot: TroubleSpot): string {
  const path = pathTo(rep, spot.nodeId);
  const fens = path.map((n) => n.fen);
  const opening = openingOfLine(fens, rep.side) ?? lineOpening(fens);
  const move = moveLabel(path.length, path[path.length - 1].san, true);
  return opening ? `${opening}, ${move}` : move;
}
