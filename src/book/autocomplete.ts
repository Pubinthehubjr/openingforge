import { Chess } from 'chess.js';
import { positionKey } from '../lib/lichess';
import type { EditorLine, LineEntry } from '../lib/line';
import { saveLine } from '../lib/line';
import { Evaluate, checkMove, levelOf } from '../lib/mistakes';
import { ROOT_ID, Repertoire, START_FEN, turnOf } from '../lib/repertoire';
import type { BookMove } from './appBook';
import type { Pool } from './bookView';

/** Lines run to about this move; from near it, or once it is all prepared, they go further. */
const USUAL_MOVE = 10;
const FURTHER = 5;
const LAST_MOVE = 40;
/**
 * An opponent's reply gets a line of its own if at least this share of games from the start position meet
 * it. As the shares add up to 1, there are never more than 10 lines.
 */
export const MIN_SHARE = 0.1;
/** Fewer 2000+ games than this say little, so everyone's games are counted instead. */
const MIN_STRONG = 20;
/** How many popular moves to try before taking Stockfish's own choice, and how popular they must be. */
const TRIES = 3;
const MIN_TRY_SHARE = 0.1;

type Lookup = (fen: string) => BookMove[] | null | undefined;

export interface CompletedLine {
  /** Every move from the start of the game. Those already in the repertoire have their `savedId`. */
  entries: LineEntry[];
  /**
   * The opponent's reply that sets this line apart from the others: how many moves into the game it comes,
   * and the share of games from the start position that reach it, 0 to 1. Missing if there was no choice.
   */
  branch?: { ply: number; share: number };
  /** The share of the rarest reply in it, leaving out those that are the most common in their position. */
  rarest: number;
}

export interface CompleteOptions {
  rep: Repertoire;
  /** The moves that start the line, up to the board position. */
  start: LineEntry[];
  lookup: Lookup;
  evaluate: Evaluate;
  /** Called with the number of the user's moves chosen so far. */
  onProgress?: (moves: number) => void;
}

/**
 * Carries a started line on with the opponent's main replies. The opponent plays what people play most. The
 * user's saved moves are followed where there are any; elsewhere they get the move 2000+ players choose
 * most, unless Stockfish finds fault with it. Every line ends on the user's move, and only lines with
 * something new are given, most likely first. Null if the engine was taken over or stopped.
 */
export async function completeLines(opts: CompleteOptions): Promise<CompletedLine[] | null> {
  const from = Math.ceil(opts.start.length / 2);
  // The same position can come up in several lines: always answer it the same way.
  const answers = savedAnswers(opts.rep);
  for (let to = from >= USUAL_MOVE - 2 ? from + FURTHER : USUAL_MOVE; to <= LAST_MOVE; to += FURTHER) {
    const all = await mainLines(opts, to, MIN_SHARE, answers);
    if (!all) return null;
    const fresh = all.filter((l) => l.entries.slice(opts.start.length).some((e) => !e.savedId));
    if (fresh.length > 0) return fresh.sort((a, b) => (b.branch?.share ?? 1) - (a.branch?.share ?? 1));
    // Nothing reached this far, so the book has run out.
    if (!all.some((l) => Math.ceil(l.entries.length / 2) >= to)) return [];
  }
  return [];
}

/**
 * The lines from `start` to about move `to`: one for the most common reply in each position, and one for
 * every other reply that at least `minShare` of games from the start position meet. Moves chosen for the user
 * are noted in `answers`.
 */
export async function mainLines(
  opts: CompleteOptions,
  to: number,
  minShare: number,
  answers = savedAnswers(opts.rep),
): Promise<CompletedLine[] | null> {
  const { rep, start, lookup, evaluate, onProgress } = opts;
  const lines: CompletedLine[] = [];
  let chosen = 0;

  /** Follows one position. False if it leads nowhere, null if the engine was taken away. */
  const visit = async (
    entries: LineEntry[],
    share: number,
    rarest: number,
    branch?: CompletedLine['branch'],
  ): Promise<boolean | null> => {
    const fen = entries.length ? entries[entries.length - 1].fen : START_FEN;

    if (turnOf(fen) === rep.side) {
      const key = positionKey(fen);
      let uci = savedChild(rep, entries) ?? answers.get(key);
      if (!uci) {
        const pick = await chooseMove(fen, rep.side, lookup, evaluate);
        if (pick === null) return null;
        if (pick === undefined) return false;
        uci = pick;
        answers.set(key, uci);
      }
      onProgress?.(++chosen);
      return visit(addEntry(rep, entries, uci), share, rarest, branch);
    }

    // The user has just moved, so the line can end here.
    const done = () => (lines.push({ entries, branch, rarest }), true);
    if (Math.ceil(entries.length / 2) >= to) return done();
    const replies = ranked(lookup(fen), 'all');
    const main = replies.filter((r, i) => i === 0 || share * r.share >= minShare);
    let led = false;
    for (const r of main) {
      const reached = share * r.share;
      const next = main.length > 1 ? { ply: entries.length + 1, share: reached } : branch;
      const res = await visit(addEntry(rep, entries, r.uci), reached, r === main[0] ? rarest : reached, next);
      if (res === null) return null;
      led ||= res;
    }
    return led || done();
  };

  return (await visit(start, 1, 1)) === null ? null : lines;
}

/** The user's move for a position: undefined if the book has none, null if the engine was taken away. */
export async function chooseMove(
  fen: string,
  side: Repertoire['side'],
  lookup: Lookup,
  evaluate: Evaluate,
): Promise<string | undefined | null> {
  const moves = lookup(fen);
  const strong = ranked(moves, 'strong');
  const popular = strong.reduce((t, m) => t + m.games, 0) >= MIN_STRONG ? strong : ranked(moves, 'all');
  let best: string | undefined;
  for (const m of popular.slice(0, TRIES)) {
    if (best && m.share < MIN_TRY_SHARE) break;
    const check = await checkMove(evaluate, fen, m.uci, side);
    if (!check) return null;
    if (!levelOf(check)) return m.uci;
    best = check.best;
  }
  return best;
}

function ranked(moves: BookMove[] | null | undefined, pool: Pool): { uci: string; games: number; share: number }[] {
  const total = (moves ?? []).reduce((t, m) => t + m[pool].games, 0);
  return (moves ?? [])
    .filter((m) => m[pool].games > 0)
    .map((m) => ({ uci: m.uci, games: m[pool].games, share: m[pool].games / total }))
    .sort((a, b) => b.games - a.games);
}

/** The main saved move after these moves, if they are all saved. */
function savedChild(rep: Repertoire, entries: LineEntry[]): string | undefined {
  const id = entries.length ? entries[entries.length - 1].savedId : ROOT_ID;
  const child = id ? rep.nodes[id]?.children[0] : undefined;
  return child ? rep.nodes[child].uci : undefined;
}

/** The user's main saved move in every position of the repertoire. */
export function savedAnswers(rep: Repertoire): Map<string, string> {
  const answers = new Map<string, string>();
  for (const node of Object.values(rep.nodes)) {
    const child = node.children[0];
    const key = positionKey(node.fen);
    if (child && turnOf(node.fen) === rep.side && !answers.has(key)) answers.set(key, rep.nodes[child].uci);
  }
  return answers;
}

function addEntry(rep: Repertoire, entries: LineEntry[], uci: string): LineEntry[] {
  const last = entries[entries.length - 1];
  const chess = new Chess(last?.fen ?? START_FEN);
  const { san } = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const parentId = last ? last.savedId : ROOT_ID;
  const savedId = parentId ? rep.nodes[parentId]?.children.find((c) => rep.nodes[c].uci === uci) : undefined;
  return [...entries, { san, uci, fen: chess.fen(), savedId: savedId ?? null }];
}

/** Saves the chosen lines, starting moves included, and marks the ones of `line` that are saved now. */
export function addCompleted(
  rep: Repertoire,
  line: EditorLine,
  chosen: CompletedLine[],
  now = Date.now(),
): { rep: Repertoire; line: EditorLine } {
  let next = rep;
  for (const c of chosen) next = saveLine(next, { entries: c.entries, cursor: 0 }, now).rep;
  let id: string | undefined = ROOT_ID;
  const entries = line.entries.map((e) => {
    id = id && next.nodes[id].children.find((c) => next.nodes[c].uci === e.uci);
    return { ...e, savedId: id ?? null };
  });
  return { rep: next, line: { ...line, entries } };
}
