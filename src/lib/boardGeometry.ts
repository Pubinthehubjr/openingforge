import type { Side } from './repertoire';

const FILES = 'abcdefgh';

/** Board geometry, kept apart from the board component so it can be tested on a computer. */

/** The square drawn at a row and column (0-7 from the top left) for the side at the bottom. */
export function squareAt(row: number, col: number, orientation: Side): string {
  const file = orientation === 'w' ? col : 7 - col;
  const rank = orientation === 'w' ? 7 - row : row;
  return FILES[file] + (rank + 1);
}

/** The square under a point on the board, or null off the board. */
export function squareFromPoint(x: number, y: number, cell: number, orientation: Side): string | null {
  const col = Math.floor(x / cell);
  const row = Math.floor(y / cell);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  return squareAt(row, col, orientation);
}
