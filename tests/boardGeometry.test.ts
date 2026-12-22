/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { squareAt, squareFromPoint } from '../src/lib/boardGeometry';

test('the square under a finger, from either side of the board', () => {
  const cell = 40; // a 320-point board
  // White at the bottom: top left is a8, bottom right is h1.
  assert.equal(squareFromPoint(5, 5, cell, 'w'), 'a8');
  assert.equal(squareFromPoint(315, 315, cell, 'w'), 'h1');
  assert.equal(squareFromPoint(4 * cell + 1, 6 * cell + 39, cell, 'w'), 'e2');
  // Black at the bottom: top left is h1, bottom right is a8.
  assert.equal(squareFromPoint(5, 5, cell, 'b'), 'h1');
  assert.equal(squareFromPoint(315, 315, cell, 'b'), 'a8');
  assert.equal(squareFromPoint(3 * cell + 1, 1 * cell + 1, cell, 'b'), 'e2');
  // Off the board: dropping there puts the piece back.
  assert.equal(squareFromPoint(-1, 100, cell, 'w'), null);
  assert.equal(squareFromPoint(100, 320, cell, 'w'), null);
  // Every square once.
  const all = new Set<string>();
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) all.add(squareAt(r, c, 'b'));
  assert.equal(all.size, 64);
});
