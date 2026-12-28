import { Chess } from 'chess.js';
import { positionKey } from '../lib/lichess';
import type { Evaluate } from '../lib/mistakes';
import { Repertoire, addMove } from '../lib/repertoire';
import type { BookMove } from './appBook';
import { chooseMove, savedAnswers } from './autocomplete';
import type { Gap } from './gaps';

const moveOf = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** The position a gap leaves you to answer: after the opponent's move, if it is one you have not prepared. */
export function gapFen(rep: Repertoire, gap: Gap): string {
  const { fen } = rep.nodes[gap.nodeId];
  if (!gap.uci) return fen;
  const chess = new Chess(fen);
  chess.move(moveOf(gap.uci));
  return chess.fen();
}

export function sanAt(fen: string, uci: string): string {
  return new Chess(fen).move(moveOf(uci)).san;
}

/**
 * A move to answer a gap with: the user's own, if they have one saved for the position on another line, or
 * else as Autocomplete chooses. Undefined if the book has none, null if the engine was taken over.
 */
export async function answerFor(
  rep: Repertoire,
  fen: string,
  lookup: (fen: string) => BookMove[] | null | undefined,
  evaluate: Evaluate,
): Promise<string | undefined | null> {
  return savedAnswers(rep).get(positionKey(fen)) ?? chooseMove(fen, rep.side, lookup, evaluate);
}

/** Adds an answer to a gap. `added` is the first new move; deleting it undoes this. */
export function fillGap(rep: Repertoire, gap: Gap, uci: string, now = Date.now()): { rep: Repertoire; added: string } | null {
  if (!rep.nodes[gap.nodeId]) return null;
  const reply = gap.uci ? addMove(rep, gap.nodeId, moveOf(gap.uci), now) : { rep, nodeId: gap.nodeId };
  const mine = reply && addMove(reply.rep, reply.nodeId, moveOf(uci), now);
  return mine && { rep: mine.rep, added: gap.uci ? reply.nodeId : mine.nodeId };
}
