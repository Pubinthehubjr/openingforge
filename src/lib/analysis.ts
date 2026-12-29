import { Chess } from 'chess.js';
import { MoveInput, START_FEN } from './repertoire';

/** A line on the analysis board: every move from the start, and how many of them are on the board. */

export interface AnalysedMove {
  san: string;
  uci: string;
  fen: string;
}

export interface AnalysisLine {
  moves: AnalysedMove[];
  cursor: number;
}

function step(fen: string, move: MoveInput | string): AnalysedMove | null {
  const chess = new Chess(fen);
  try {
    const m = chess.move(move);
    return { san: m.san, uci: m.from + m.to + (m.promotion ?? ''), fen: chess.fen() };
  } catch {
    return null;
  }
}

const toMove = (uci: string): MoveInput => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

export const fenOf = (l: AnalysisLine) => (l.cursor === 0 ? START_FEN : l.moves[l.cursor - 1].fen);

/** Reads moves in UCI, stopping at the first that can't be played. */
export function lineOf(ucis: string[], cursor = ucis.length): AnalysisLine {
  const moves: AnalysedMove[] = [];
  for (const uci of ucis) {
    const m = step(moves[moves.length - 1]?.fen ?? START_FEN, toMove(uci));
    if (!m) break;
    moves.push(m);
  }
  return { moves, cursor: Math.max(0, Math.min(cursor, moves.length)) };
}

/** Moves in SAN from a position, as UCI, stopping at the first that can't be played. */
export function ucisOf(fen: string, sans: string[]): string[] {
  const out: string[] = [];
  for (const san of sans) {
    const m = step(fen, san);
    if (!m) break;
    out.push(m.uci);
    fen = m.fen;
  }
  return out;
}

/** Plays a move. If it is not the line's next one, it takes the place of the rest. Null if it is not legal. */
export function playOn(l: AnalysisLine, move: MoveInput): AnalysisLine | null {
  const m = step(fenOf(l), { ...move, promotion: move.promotion ?? 'q' });
  if (!m) return null;
  const same = l.moves[l.cursor]?.uci === m.uci;
  return { moves: same ? l.moves : [...l.moves.slice(0, l.cursor), m], cursor: l.cursor + 1 };
}

/** The analysis board, open on a line with this many of its moves played. */
export const analysePath = (ucis: string[], at: number, side: 'w' | 'b') => `/analyse?moves=${ucis.join(',')}&at=${at}&side=${side}` as const;
