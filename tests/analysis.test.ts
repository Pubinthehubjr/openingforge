/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysePath, fenOf, lineOf, playOn, ucisOf } from '../src/lib/analysis';
import { START_FEN } from '../src/lib/repertoire';

const sans = (l: { moves: { san: string }[] }) => l.moves.map((m) => m.san).join(' ');

test('a line opens with some of its moves played, and the rest to step through', () => {
  const l = lineOf(['e2e4', 'e7e5', 'g1f3', 'b8c6'], 3);
  assert.equal(sans(l), 'e4 e5 Nf3 Nc6');
  assert.equal(l.cursor, 3);
  assert.equal(fenOf(l), l.moves[2].fen);
  assert.equal(fenOf({ ...l, cursor: 0 }), START_FEN);
  assert.deepEqual(lineOf([]), { moves: [], cursor: 0 });
  assert.equal(sans(lineOf(['e2e4', 'e2e4', 'g1f3'])), 'e4');
});

test('the next move of the line steps on, and another one replaces what follows', () => {
  const l = lineOf(['e2e4', 'e7e5', 'g1f3', 'b8c6'], 2);
  const same = playOn(l, { from: 'g1', to: 'f3' })!;
  assert.equal(sans(same), 'e4 e5 Nf3 Nc6');
  assert.equal(same.cursor, 3);
  const other = playOn(l, { from: 'f1', to: 'c4' })!;
  assert.equal(sans(other), 'e4 e5 Bc4');
  assert.equal(other.cursor, 3);
  assert.equal(playOn(l, { from: 'e4', to: 'e6' }), null);
});

test("Stockfish's moves become a line for the board", () => {
  const { fen } = lineOf(['e2e4', 'e7e5']).moves[1];
  assert.deepEqual(ucisOf(fen, ['Nf3', 'Nc6', 'Bb5', 'nonsense', 'O-O']), ['g1f3', 'b8c6', 'f1b5']);
  assert.equal(analysePath(['e2e4', 'e7e5'], 1, 'b'), '/analyse?moves=e2e4,e7e5&at=1&side=b');
});
