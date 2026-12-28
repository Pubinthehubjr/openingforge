/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { moveSound } from '../src/lib/moveSound';

/** The sound of the last of these moves. */
function soundOf(line: string, fen?: string) {
  const chess = new Chess(fen);
  let before = chess.fen();
  let move = { from: '', to: '' };
  for (const san of line.split(' ')) {
    before = chess.fen();
    move = chess.move(san);
  }
  return moveSound(before, chess.fen(), move);
}

test('moves, captures, castling and checks sound different', () => {
  assert.equal(soundOf('e4'), 'move');
  assert.equal(soundOf('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O'), 'castle');
  assert.equal(soundOf('d4 d5 Nc3 Nc6 Bf4 Bf5 Qd2 Qd7 O-O-O'), 'castle');
  assert.equal(soundOf('e4 d5 exd5'), 'capture');
  assert.equal(soundOf('e4 a6 e5 d5 exd6'), 'capture');
  assert.equal(soundOf('e4 f5 Qh5+'), 'check');
  assert.equal(soundOf('f3 e5 g4 Qh4#'), 'check');
  assert.equal(soundOf('b8=N', '7k/1P6/8/8/8/8/8/K7 w - - 0 1'), 'move');
});

test('stepping back, jumping ahead and starting again are silent', () => {
  const fens = [new Chess().fen()];
  const chess = new Chess();
  const moves = ['e4', 'e5', 'Nf3'].map((m) => {
    const played = chess.move(m);
    fens.push(chess.fen());
    return played;
  });
  assert.equal(moveSound(fens[2], fens[1], moves[0]), null);
  assert.equal(moveSound(fens[0], fens[3], moves[2]), null);
  assert.equal(moveSound(fens[3], fens[0], null), null);
  assert.equal(moveSound(fens[1], fens[1], moves[0]), null);
});
