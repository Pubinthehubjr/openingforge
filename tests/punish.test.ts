/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import type { BookMove } from '../src/book/appBook';
import { Suspect, grade, gradeAhead, knownGrade, play, punish, staysIn, stepsTo, suspects } from '../src/book/blunders';
import { emptySide, findGroup } from '../src/lib/groups';
import type { Evaluate, Verdict } from '../src/lib/mistakes';
import { PunishRecords, Puzzle, ROUND, again, extend, fresh, record, takeTurns } from '../src/lib/punishRound';
import { ROOT_ID, Repertoire, Side, addMove } from '../src/lib/repertoire';

function build(side: Side, ...lines: string[]): Repertoire {
  let rep = emptySide(side, 0);
  for (const l of lines) {
    const chess = new Chess();
    let id = ROOT_ID;
    for (const san of l.split(' ')) {
      const m = chess.move(san);
      const res = addMove(rep, id, { from: m.from, to: m.to }, 0)!;
      rep = res.rep;
      id = res.nodeId;
    }
  }
  return rep;
}
const fenAfter = (moves: string) => {
  const c = new Chess();
  for (const san of moves.split(' ')) c.move(san);
  return c.fen();
};
const move = (uci: string, white: number, draws: number, black: number): BookMove => {
  const all = { white, draws, black, games: white + draws + black };
  return { uci, all, strong: all };
};

const rep = build('w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3');
const italian = findGroup(rep, 'Italian Game')!;
const AT = fenAfter('e4 e5 Nf3 Nc6 Bc4');
const BOOK = new Map([
  [AT, [move('f8c5', 5000, 500, 4500), move('g8f6', 5000, 500, 4500), move('h7h6', 700, 0, 300), move('c6d4', 60, 0, 40), move('a7a5', 40, 0, 1)]],
  [fenAfter('e4'), [move('e7e5', 5000, 0, 5000), move('g7g5', 900, 0, 100)]],
]);
const lookup = (fen: string) => BOOK.get(fen);

test('suspects are unprepared moves with enough games, those that scored worst for the opponent first', async () => {
  const all = await suspects(rep, lookup, italian);
  assert.deepEqual(all.map((s) => s.uci), ['g7g5', 'h7h6', 'c6d4']);
  assert.ok(all[1].hint > all[2].hint);
  assert.equal(all[1].games, 1000);
});

test('moves that leave the opening are not used for it', async () => {
  const all = await suspects(rep, lookup, italian);
  assert.deepEqual(all.filter((s) => staysIn(s, italian)).map((s) => s.uci), ['h7h6', 'c6d4']);
});

test('it carries on past the saved lines, with the reply people play and the move the user would', async () => {
  const deep = new Map([
    ...BOOK,
    [fenAfter('e4 e5 Nf3'), [move('b8c6', 5000, 0, 5000)]],
    // After 3...h6, which the user has no answer to: 2000+ players choose d4, so the search goes on from there.
    [fenAfter('e4 e5 Nf3 Nc6 Bc4 h6'), [move('d2d4', 600, 0, 300), move('e1g1', 100, 0, 100)]],
    [fenAfter('e4 e5 Nf3 Nc6 Bc4 h6 d4'), [move('e5d4', 500, 0, 400), move('a7a6', 90, 0, 10)]],
    // And past the end of a saved line, where the opponent is to move.
    [fenAfter('e4 e5 Nf3 Nc6 Bc4 Nf6 d3'), [move('f8e7', 500, 0, 500), move('f6e4', 95, 0, 5)]],
  ]);
  const all = (await suspects(rep, (fen) => deep.get(fen), italian)).filter((s) => staysIn(s, italian));
  const line = (uci: string) => stepsTo(all.find((s) => s.uci === uci)!.after);
  assert.equal(line('a7a6').map((s) => s.san).join(' '), 'e4 e5 Nf3 Nc6 Bc4 h6 d4');
  assert.deepEqual(line('a7a6').map((s) => s.saved), [true, true, true, true, true, false, false]);
  assert.equal(line('f6e4').map((s) => s.san).join(' '), 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3');
});

test('past the saved lines, the user keeps to their opening and to their own saved answers', async () => {
  const both = build('w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 'e4 c5 Nf3 d6 d4');
  const group = findGroup(both, 'Italian Game')!;
  const book = new Map([
    [fenAfter('e4'), [move('e7e5', 500, 0, 500), move('c7c5', 500, 0, 500)]],
    [fenAfter('e4 e5'), [move('g1f3', 900, 0, 100)]],
    [fenAfter('e4 e5 Nf3'), [move('b8c6', 500, 0, 400), move('d7d6', 300, 0, 200)]],
    [fenAfter('e4 e5 Nf3 d6'), [move('d2d4', 300, 0, 200)]],
    [fenAfter('e4 e5 Nf3 d6 d4'), [move('g7g5', 90, 0, 10)]],
    [fenAfter('e4 c5 Nf3 d6 d4'), [move('g7g5', 90, 0, 10)]],
  ]);
  const all = await suspects(both, (fen) => book.get(fen), group);
  assert.ok(!all.some((s) => s.uci === 'g7g5'), 'neither the Philidor nor the Sicilian belongs here');
});

const suspect: Suspect = { key: 'k', side: 'w', after: null, fen: AT, uci: 'h7h6', games: 100, share: 0.1, hint: 0.1 };
/** An engine that gives these scores before and after the move. */
const engine = (before: number, after: number, others: number[] = []): Evaluate => async (fen, { moves }) => {
  const cp = fen === AT ? before : after;
  const v: Verdict = { cp, best: 'd2d4', line: ['d4', 'exd4', 'O-O', 'Nf6', 'e5', 'd5'] };
  return moves ? { ...v, top: [cp, ...others].map((c, i) => ({ uci: ['d2d4', 'b1c3', 'e1g1'][i], cp: c })) } : v;
};

test('a blunder must cost enough, leave a good position and have a clear answer', async () => {
  const found = await punish(engine(30, 500, [150, 100]), suspect);
  assert.ok(found);
  assert.deepEqual(found.good, ['d2d4']);
  assert.equal(found.line.length, 5);
  assert.deepEqual((await punish(engine(30, 500, [490, 100]), suspect) as { good: string[] }).good, ['d2d4', 'b1c3']);
  assert.equal(await punish(engine(30, 60, [0, 0]), suspect), false, 'costs too little');
  assert.equal(await punish(engine(400, 500, [100, 0]), suspect), false, 'was winning anyway');
  assert.equal(await punish(engine(-600, 0, [-300, -300]), suspect), false, 'still not better');
  assert.equal(await punish(engine(30, 500, [490, 480]), suspect), false, 'anything wins');
  assert.deepEqual((await punish(engine(30, 500, [380, 100]), suspect) as { good: string[] }).good, ['d2d4'], 'a second good move does not spoil it');
  assert.equal(await punish(async () => null, suspect), null, 'engine taken over');
});

test('every move is graded: the best, others that still gain from the blunder, and those that let them off', async () => {
  const p = { ...suspect, good: ['d2d4'], line: ['d4'], chances: 90, before: 52 };
  const scores: Record<string, number> = { b1c3: 560, e1g1: 300, a2a3: 80, h2h3: 180 };
  const ev: Evaluate = async (_fen, { only }) => ({ cp: scores[only!], best: only!, line: [] });
  const none: Evaluate = async () => null;
  assert.equal(await grade(none, p, 'd2d4'), 'best', 'known without asking');
  assert.equal(await grade(ev, p, 'b1c3'), 'best', 'about as good');
  assert.equal(await grade(ev, p, 'e1g1'), 'good');
  assert.equal(await grade(ev, p, 'a2a3'), 'miss');
  assert.equal(await grade(ev, p, 'h2h3'), 'miss', 'better than before, but keeps little of it');
  assert.equal(await grade(ev, { ...p, before: undefined }, 'e1g1'), 'good', 'found by an earlier version');
  assert.equal(await grade(none, p, 'e1g1'), null);
});

test('one search grades the likeliest replies in advance, and the rest when the last of them misses', async () => {
  const p = { ...suspect, good: ['d2d4'], line: ['d4'], chances: 90, before: 52 };
  const ev = (cps: number[]): Evaluate => async (_fen, { moves }) => {
    assert.equal(moves, 6);
    const top = cps.map((cp, i) => ({ uci: ['d2d4', 'b1c3', 'e1g1', 'a2a3', 'h2h3', 'b2b3'][i], cp }));
    return { cp: cps[0], best: 'd2d4', line: [], top };
  };
  const all = { ...p, ...(await gradeAhead(ev([600, 560, 300, 80, 60, 40]), p))! };
  assert.deepEqual(['d2d4', 'b1c3', 'e1g1', 'a2a3', 'c2c3'].map((m) => knownGrade(all, m)), ['best', 'best', 'good', 'miss', 'miss']);
  const some = { ...p, ...(await gradeAhead(ev([600, 560, 500, 400, 350, 300]), p))! };
  assert.equal(knownGrade(some, 'b2b3'), 'good');
  assert.equal(knownGrade(some, 'c2c3'), undefined, 'the rest might be good too');
  assert.equal(knownGrade(p, 'e1g1'), undefined);
  assert.equal(await grade(async () => null, all, 'c2c3'), 'miss', 'no search needed');
  assert.equal(await gradeAhead(async () => null, p), null);
});

test('it works for Black too, whose scores are the other way round', async () => {
  const fen = fenAfter('e4 c6 Nf3 d5 exd5 cxd5 Bb5+ Bd7');
  const s: Suspect = { ...suspect, side: 'b', fen, uci: 'b5d7' };
  const ev: Evaluate = async (f, { moves }) => ({ cp: f === fen ? 0 : -500, best: 'b8d7', line: ['Nxd7'], top: moves ? [{ uci: 'b8d7', cp: -500 }, { uci: 'd8d7', cp: 100 }] : undefined });
  assert.deepEqual((await punish(ev, s) as { good: string[] }).good, ['b8d7']);
});

test('a move that ends the game or cannot be played is no puzzle', () => {
  assert.equal(play(fenAfter('f3 e5 g4'), 'd8h4'), null);
  assert.equal(play(AT, 'a1a8'), null);
});

test('rounds take new blunders first, then missed ones, then the oldest, with no repeats', () => {
  const p = (key: string, games: number) => ({ key, games }) as Puzzle;
  const known = [p('a', 5), p('b', 50), p('c', 9), p('d', 1), p('e', 2)];
  let records: PunishRecords = {};
  records = record(records, 'c', true, 200);
  records = record(records, 'd', true, 100);
  records = record(records, 'e', false, 300);
  assert.deepEqual(fresh(known, records).map((x) => x.key), ['b', 'a']);
  assert.deepEqual(again(known, records).map((x) => x.key), ['e', 'd', 'c']);
  records = record(record(records, 'e', true, 400), 'e', true, 500);
  assert.equal(records.e.right, 2);
  assert.deepEqual(again(known, records).map((x) => x.key), ['d', 'c', 'e']);
  assert.deepEqual(extend([known[0]], known).map((x) => x.key), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(extend([], Array.from({ length: 20 }, (_, i) => p(`${i}`, 1))).length, ROUND);
});

test('a round over several openings takes from each in turn, without repeats', async () => {
  const p = (key: string) => ({ key }) as Puzzle;
  const source = (known: string[], later: (string | null)[]) => async () => ({
    known: known.map(p),
    search: async () => {
      const next = later.shift();
      return next === undefined ? (false as const) : next && p(next);
    },
  });
  const run = async (max: number) => {
    const got: string[] = [];
    await takeTurns([source(['a1', 'a2'], [null, 'a3']), source([], []), source(['a1', 'b1'], ['a2', 'b2'])] as never, (x) => got.push(x.key), () => got.length >= max);
    return got;
  };
  assert.deepEqual(await run(99), ['a1', 'b1', 'a2', 'b2', 'a3']);
  assert.deepEqual(await run(2), ['a1', 'b1']);
});
