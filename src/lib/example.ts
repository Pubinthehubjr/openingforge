import { Chess } from 'chess.js';
import { ROOT_ID, Repertoire, addMove } from './repertoire';

/**
 * A small Italian Game repertoire for White, for someone who wants to try the app before entering lines of
 * their own: the usual quiet setup against Black's main replies. Each line ends on White's move.
 */
export const EXAMPLE_LINES = [
  'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1',
  'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6 c3',
  'e4 e5 Nf3 Nc6 Bc4 h6 O-O Nf6 d3 d6 c3',
  'e4 e5 Nf3 Nc6 Bc4 d6 c3 Nf6 d3 Be7 O-O',
  'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxd4 exd4 O-O',
];

/** Adds the example lines to the White repertoire, keeping everything already there. */
export function addExample(white: Repertoire, now = Date.now()): Repertoire {
  let rep = white;
  for (const line of EXAMPLE_LINES) {
    const chess = new Chess();
    let id = ROOT_ID;
    for (const san of line.split(' ')) {
      const m = chess.move(san);
      const res = addMove(rep, id, { from: m.from, to: m.to }, now)!;
      rep = res.rep;
      id = res.nodeId;
    }
  }
  return rep;
}
