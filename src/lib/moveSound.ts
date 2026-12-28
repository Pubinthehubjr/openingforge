import { Chess, Square } from 'chess.js';

export type MoveSound = 'move' | 'capture' | 'castle' | 'check';

/**
 * The sound for a board going from one position to the next, or null if that is not `move` being played:
 * stepping back, jumping along a line or starting a new one make no sound.
 */
export function moveSound(before: string, after: string, move?: { from: string; to: string } | null): MoveSound | null {
  if (!move || before === after) return null;
  const chess = new Chess(before);
  // The piece it promoted to, if it did.
  const promotion = new Chess(after).get(move.to as Square)?.type;
  let played;
  try {
    played = chess.move({ ...move, promotion });
  } catch {
    return null;
  }
  if (chess.fen().split(' ')[0] !== after.split(' ')[0]) return null;
  return chess.inCheck() ? 'check' : played.captured ? 'capture' : /[kq]/.test(played.flags) ? 'castle' : 'move';
}
