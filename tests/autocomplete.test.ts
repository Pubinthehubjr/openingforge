/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import type { BookMove } from '../src/book/appBook';
import { CompleteOptions, addCompleted, completeLines } from '../src/book/autocomplete';
import { emptySide } from '../src/lib/groups';
import { EMPTY_LINE, EditorLine, playOnLine, saveLine, unsavedCount } from '../src/lib/line';
import type { Evaluate } from '../src/lib/mistakes';
import { positionKey } from '../src/lib/lichess';
import { Repertoire, turnOf } from '../src/lib/repertoire';

/** A little book: `[line, games by everyone, games by 2000+]`, counted at every position on the way. */
function bookOf(...games: [string, number, number][]) {
  const positions = new Map<string, Map<string, BookMove>>();
  for (const [line, all, strong] of games) {
    const chess = new Chess();
    for (const san of line.split(' ')) {
      const key = positionKey(chess.fen());
      const m = chess.move(san);
      const uci = m.from + m.to;
      const moves = positions.get(key) ?? new Map<string, BookMove>();
      const none = { games: 0, white: 0, draws: 0, black: 0 };
      const move = moves.get(uci) ?? ({ uci, all: { ...none }, strong: { ...none } } as BookMove);
      move.all.games += all;
      move.strong.games += strong;
      moves.set(uci, move);
      positions.set(key, moves);
    }
  }
  return (fen: string) => {
    const moves = positions.get(positionKey(fen));
    return moves ? [...moves.values()] : null;
  };
}

function started(rep: Repertoire, line: string): EditorLine {
  const chess = new Chess();
  return line.split(' ').reduce((l, san) => playOnLine(rep, l, chess.move(san))!, EMPTY_LINE);
}

/** An engine that likes every move but `bad`, instead of which it plays `best`. */
const engine = (bad: string[] = [], best = ''): Evaluate => async (_fen, { only }) => ({
  cp: only && bad.includes(only) ? (turnOf(_fen) === 'w' ? -400 : 400) : 0,
  best,
  line: [],
});

const run = (o: Partial<CompleteOptions> & Pick<CompleteOptions, 'rep' | 'start' | 'lookup'>) =>
  completeLines({ evaluate: engine(), ...o });
const sans = (l: { entries: { san: string }[] }) => l.entries.map((e) => e.san).join(' ');

const BOOK = bookOf(
  ['e4 e5 Nf3 Nc6 Bc4 Nf6 d3', 50, 50],
  ['e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 40, 40],
  ['e4 e5 Nf3 Nc6 Bc4 Bc5 O-O', 60, 10],
  ['e4 e5 Nf3 Nc6 Bc4 h6 O-O', 5, 5],
);

test('main replies get a line each, most likely first, and rare ones are left out', async () => {
  const rep = emptySide('w', 0);
  const lines = (await run({ rep, start: started(rep, 'e4 e5 Nf3 Nc6 Bc4').entries, lookup: BOOK }))!;
  // Your moves are the 2000+ players' choice: c3, though more people castle.
  assert.deepEqual(lines.map(sans), ['e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3']);
  // The shares are of the reply where the lines part, 3...Bc5 and 3...Nf6.
  assert.deepEqual(lines.map((l) => l.branch?.ply), [6, 6]);
  assert.ok(Math.abs(lines[0].branch!.share - 100 / 155) < 1e-9);
  assert.ok(Math.abs(lines[1].branch!.share - 50 / 155) < 1e-9);
});

test('a popular move Stockfish faults gives way to the next, then to its own choice', async () => {
  const rep = emptySide('w', 0);
  const start = started(rep, 'e4 e5 Nf3 Nc6 Bc4 Bc5').entries;
  const next = (await run({ rep, start, lookup: BOOK, evaluate: engine(['c2c3'], 'd2d3') }))!;
  assert.equal(sans(next[0]), 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O');
  const own = (await run({ rep, start, lookup: BOOK, evaluate: engine(['c2c3', 'e1g1'], 'd2d3') }))!;
  assert.equal(sans(own[0]), 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3');
});

test('saved moves are followed, and prepared lines are not offered again', async () => {
  let rep = emptySide('w', 0);
  rep = saveLine(rep, started(rep, 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O'), 0).rep;
  const lines = (await run({ rep, start: started(rep, 'e4 e5 Nf3 Nc6 Bc4').entries, lookup: BOOK }))!;
  assert.deepEqual(lines.map(sans), ['e4 e5 Nf3 Nc6 Bc4 Nf6 d3']);
  // Asked again with everything prepared and the book at its end, there is nothing to add.
  rep = addCompleted(rep, EMPTY_LINE, lines, 0).rep;
  assert.deepEqual(await run({ rep, start: started(rep, 'e4 e5 Nf3 Nc6 Bc4').entries, lookup: BOOK }), []);
});

test('lines stop at move 10 on your move, and the next time go on to 15', async () => {
  // Knights out and back, for 20 moves each.
  const shuffle = Array.from({ length: 10 }, () => 'Nf3 Nf6 Ng1 Ng8').join(' ');
  const lookup = bookOf([shuffle, 100, 100]);
  for (const side of ['w', 'b'] as const) {
    const rep = emptySide(side, 0);
    const start = started(rep, 'Nf3').entries;
    const [first] = (await run({ rep, start, lookup }))!;
    assert.equal(first.entries.length, side === 'w' ? 19 : 20);
    const more = addCompleted(rep, { entries: start, cursor: 1 }, [first], 0);
    const [second] = (await run({ rep: more.rep, start: more.line.entries, lookup }))!;
    assert.equal(second.entries.length, side === 'w' ? 29 : 30);
  }
});

test('a reply you would have no move for is not added', async () => {
  const rep = emptySide('w', 0);
  const lookup = bookOf(['e4 e5 Nf3 Nc6 Bc4 Nf6', 50, 50]);
  const lines = (await run({ rep, start: started(rep, 'e4').entries, lookup }))!;
  assert.deepEqual(lines.map(sans), ['e4 e5 Nf3 Nc6 Bc4']);
});

test('stopping the engine stops the work', async () => {
  const rep = emptySide('w', 0);
  assert.equal(await run({ rep, start: started(rep, 'e4 e5').entries, lookup: BOOK, evaluate: async () => null }), null);
});

test('adding saves only the chosen lines, and keeps moves past the board position unsaved', async () => {
  const rep = emptySide('w', 0);
  const line = { ...started(rep, 'e4 e5 Nf3 Nc6 Bc4 a6'), cursor: 5 };
  const lines = (await run({ rep, start: line.entries.slice(0, 5), lookup: BOOK }))!;
  const res = addCompleted(rep, line, [lines[1]], 0);
  assert.equal(Object.keys(res.rep.nodes).length, 1 + 7);
  assert.equal(res.line.cursor, 5);
  assert.equal(unsavedCount(res.line), 1);
  assert.equal(res.line.entries[5].san, 'a6');
});
