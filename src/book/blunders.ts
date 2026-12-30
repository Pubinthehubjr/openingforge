import { Chess } from 'chess.js';
import type { Group } from '../lib/groups';
import { positionKey } from '../lib/lichess';
import { Evaluate, winningChances } from '../lib/mistakes';
import { cardOfLine } from '../lib/openings';
import { ROOT_ID, Repertoire, START_FEN, Side, turnOf } from '../lib/repertoire';
import type { BookMove, Results } from './appBook';
import { savedAnswers } from './autocomplete';

/**
 * Finds the blunders people really make against an opening: moves from the opening book, checked with
 * Stockfish, that give the user a clear way to win something.
 */

type Lookup = (fen: string) => BookMove[] | null | undefined;

/** A move on the way to a position, linked to the one before it. */
export interface Step {
  san: string;
  uci: string;
  /** The position after it. */
  fen: string;
  before: Step | null;
  /** Whether it is on one of the user's lines, rather than carrying one on. */
  saved: boolean;
}

/** A move that might be a blunder, from a position in an opening. */
export interface Suspect {
  key: string;
  side: Side;
  /** The last move before it, null at the start of the game. */
  after: Step | null;
  fen: string;
  uci: string;
  /** Games in the book with this move here, and the share of all games here. */
  games: number;
  share: number;
  /** How much likelier than usual it is to be a blunder, judging by how those games ended. */
  hint: number;
}

/** How well a move punishes a blunder: see `grade`. */
export type Grade = 'best' | 'good' | 'miss';

export interface Punishment {
  /** The moves that punish it, best first. */
  good: string[];
  /** The best one and how play goes on, in SAN. */
  line: string[];
  /** The user's winning chances after it, 0 to 100. */
  chances: number;
  /** Their chances before the blunder. Missing from those found by earlier versions of the app. */
  before?: number;
  /** How good other moves are, for those worked out so far. */
  replies?: Record<string, Grade>;
  /** Set once every move not in `replies` is known to let the opponent off. */
  restMiss?: boolean;
}

/** Fewer games than this could be one person's experiment. */
const MIN_GAMES = 50;
/** Results from few games are pulled towards the usual, as if this many ordinary ones had been added. */
const STEADY = 60;
/** What makes a blunder worth drilling: it costs this much of the opponent's winning chances... */
const MIN_LOSS = 15;
/** ...and leaves the user with at least this much. */
const MIN_CHANCES = 65;
/** A move this close to the best one is as good. */
const AS_GOOD = 5;
/** Any other that keeps this share of what the blunder gave away is good too, if not the best. */
const KEEPS = 0.4;
const QUICK_DEPTH = 12;
const SURE_DEPTH = 15;
const TOP = 3;

const scoreFor = (r: Results, side: Side) => ((side === 'w' ? r.white : r.black) + r.draws / 2) / r.games;

/** Every move up to and including this one. */
export function stepsTo(step: Step | null): Step[] {
  const out: Step[] = [];
  for (let s = step; s; s = s.before) out.unshift(s);
  return out;
}

const inOpening = (steps: Step[], group: Group) => cardOfLine(steps.map((s) => s.fen), group.side) === group.name;

/** How far past the user's own lines to look: to this move, along play that at least this share of games follow... */
const TO_MOVE = 13;
const MIN_CHANCE = 1 / 5000;
/** ...and through this many positions at most, the likeliest first. */
const MAX_EXTRA = 800;
/** Choose the user's moves from the 2000+ games only if there are at least this many. */
const MIN_STRONG = 20;
/** How many popular moves to try for one that stays in the opening. */
const TRIES = 5;

interface Place {
  step: Step | null;
  fen: string;
  /** The saved position, if it is one. */
  nodeId?: string;
  chance: number;
}

/**
 * The moves worth checking in an opening, the likeliest blunders first. It goes through the user's lines and
 * on from them: the opponent plays what people play, and the user the move they have saved or else the most
 * popular one. Replies the user has prepared for are left out. Some may leave the opening: see staysIn.
 * `pause` is awaited now and then, so that the screen can update.
 */
export async function suspects(rep: Repertoire, lookup: Lookup, group: Group, pause: () => Promise<void> = async () => {}): Promise<Suspect[]> {
  const found = new Map<string, Suspect>();
  const answers = savedAnswers(rep);
  const seen = new Set<string>();
  const extra: Place[] = [];

  const step = (from: Place, uci: string, nodeId?: string): Place | null => {
    if (nodeId) {
      const { san, fen } = rep.nodes[nodeId];
      return { step: { san, uci, fen, before: from.step, saved: true }, fen, nodeId, chance: from.chance };
    }
    const chess = new Chess(from.fen);
    try {
      const { san } = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      const fen = chess.fen();
      return { step: { san, uci, fen, before: from.step, saved: false }, fen, chance: from.chance };
    } catch {
      return null;
    }
  };

  /** Notes the suspects in a position where the opponent is to move, and queues the replies to carry on with. */
  const look = (at: Place) => {
    const here = positionKey(at.fen);
    if (seen.has(here)) return;
    seen.add(here);
    const moves = lookup(at.fen);
    if (!moves) return;
    const games = moves.reduce((n, m) => n + m.all.games, 0);
    if (games === 0) return;
    const usual = moves.reduce((n, m) => n + scoreFor(m.all, rep.side) * m.all.games, 0) / games;
    const prepared = new Set((at.nodeId ? rep.nodes[at.nodeId].children : []).map((c) => rep.nodes[c].uci));
    const deepEnough = stepsTo(at.step).length >= 2 * TO_MOVE - 1;
    for (const m of moves) {
      if (prepared.has(m.uci)) continue;
      const share = m.all.games / games;
      const chance = at.chance * share;
      if (chance >= MIN_CHANCE && !deepEnough) {
        const next = step(at, m.uci);
        if (next) extra.push({ ...next, chance });
      }
      if (m.all.games < MIN_GAMES) continue;
      const key = `${here}:${m.uci}`;
      const hint = ((scoreFor(m.all, rep.side) - usual) * m.all.games) / (m.all.games + STEADY);
      found.set(key, { key, side: rep.side, after: at.step, fen: at.fen, uci: m.uci, games: m.all.games, share, hint });
    }
  };

  /** Goes through the group's saved lines. A line can stop with either side to move. */
  let n = 0;
  const walk = async (at: Place) => {
    if (++n % 25 === 0) await pause();
    const mine = turnOf(at.fen) === rep.side;
    const children = rep.nodes[at.nodeId!].children;
    const moves = mine ? null : lookup(at.fen);
    const games = moves?.reduce((t, m) => t + m.all.games, 0) ?? 0;
    if (!mine) look(at);
    else if (children.length === 0) extra.push(at);
    for (const c of children) {
      if (!group.nodes.has(c)) continue;
      const { uci } = rep.nodes[c];
      const share = mine ? 1 : games ? (moves!.find((m) => m.uci === uci)?.all.games ?? 0) / games : 0;
      await walk({ ...step(at, uci, c)!, chance: at.chance * share });
    }
  };
  await walk({ step: null, fen: START_FEN, nodeId: ROOT_ID, chance: 1 });

  // Then on from them, with the user to move each time.
  for (let i = 0; i < MAX_EXTRA && extra.length; i++) {
    if (i % 10 === 0) await pause();
    let best = 0;
    for (let j = 1; j < extra.length; j++) if (extra[j].chance > extra[best].chance) best = j;
    const at = extra[best];
    extra[best] = extra[extra.length - 1];
    extra.pop();
    const before = stepsTo(at.step);
    const saved = answers.get(positionKey(at.fen));
    for (const uci of saved ? [saved] : popular(lookup(at.fen))) {
      const next = step(at, uci);
      if (!next || !inOpening([...before, next.step!], group)) continue;
      look(next);
      break;
    }
  }
  return [...found.values()].sort((a, b) => b.hint - a.hint);
}

/** The moves people choose most in a position, going by 2000+ players if there are enough of them. */
function popular(moves: BookMove[] | null | undefined): string[] {
  if (!moves) return [];
  const pool = moves.reduce((n, m) => n + m.strong.games, 0) >= MIN_STRONG ? 'strong' : 'all';
  return [...moves].sort((a, b) => b[pool].games - a[pool].games).slice(0, TRIES).map((m) => m.uci);
}

/** Whether a move keeps the game in the opening. Slow, so ask it only of moves about to be used. */
export function staysIn(s: Suspect, group: Group): boolean {
  const fen = play(s.fen, s.uci);
  return !!fen && inOpening([...stepsTo(s.after), { san: '', uci: s.uci, fen, before: s.after, saved: false }], group);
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
  const good = (sure.top ?? []).filter((m) => chances - winningChances(m, s.side) <= AS_GOOD).map((m) => m.uci);
  // If every top move is as good, there is nothing to find.
  if (good.length === 0 || good.length === TOP) return false;
  return { good, line: sure.line.slice(0, 5), chances, before: winningChances(before, s.side) };
}

/**
 * How well a move punishes a blunder: "best" if nothing is clearly better, "good" if it still gains from it, and
 * "miss" if it lets the opponent off. Null if the engine was taken over.
 */
export async function grade(evaluate: Evaluate, s: Suspect & Punishment, uci: string): Promise<Grade | null> {
  const known = knownGrade(s, uci);
  if (known) return known;
  const blundered = play(s.fen, s.uci);
  if (!blundered) return 'miss';
  const verdict = await evaluate(blundered, { depth: SURE_DEPTH, only: uci });
  if (!verdict) return null;
  return gradeOf(s, winningChances(verdict, s.side));
}

function gradeOf(p: Punishment, after: number): Grade {
  if (p.chances - after <= AS_GOOD) return 'best';
  const before = p.before ?? 50;
  return after >= Math.max(MIN_CHANCES, before + KEEPS * (p.chances - before)) ? 'good' : 'miss';
}

/** A move's grade, if it can be told without the engine. */
export function knownGrade(p: Punishment, uci: string): Grade | undefined {
  if (p.good.includes(uci)) return 'best';
  return p.replies?.[uci] ?? (p.restMiss ? 'miss' : undefined);
}

/** How many of the best replies to grade in advance. */
const AHEAD = 6;

/**
 * Grades the best few replies in one search, before the user has moved. If the last of them already lets the
 * opponent off, so do all the others. Null if the engine was taken over.
 */
export async function gradeAhead(evaluate: Evaluate, s: Suspect & Punishment): Promise<Pick<Punishment, 'replies' | 'restMiss'> | null> {
  const blundered = play(s.fen, s.uci);
  if (!blundered) return null;
  const verdict = await evaluate(blundered, { depth: SURE_DEPTH, moves: AHEAD });
  if (!verdict?.top) return null;
  const grades = verdict.top.map((m) => [m.uci, gradeOf(s, winningChances(m, s.side))] as const);
  const all = new Chess(blundered).moves().length <= grades.length;
  return { replies: { ...s.replies, ...Object.fromEntries(grades) }, restMiss: all || grades[grades.length - 1]?.[1] === 'miss' };
}
