/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRepertoire, ROOT_ID } from '../src/lib/repertoire';
import {
  EMPTY_LINE,
  EditorLine,
  discardUnsaved,
  forward,
  playOnLine,
  saveLine,
  toEnd,
  unsavedCount,
} from '../src/lib/line';
import { Repertoire } from '../src/lib/repertoire';

function playAll(rep: Repertoire, line: EditorLine, ...ucis: string[]) {
  for (const u of ucis) {
    const next = playOnLine(rep, line, { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    if (!next) throw new Error(`illegal ${u}`);
    line = next;
  }
  return line;
}

test('moves stay unsaved until the line is saved', () => {
  let rep = createRepertoire('t', 'w');
  let line = playAll(rep, EMPTY_LINE, 'e2e4', 'e7e5', 'g1f3', 'b8c6');
  assert.equal(unsavedCount(line), 4);
  assert.equal(rep.nodes[ROOT_ID].children.length, 0);
  ({ rep, line } = saveLine(rep, line));
  assert.equal(unsavedCount(line), 0);
  assert.equal(Object.keys(rep.nodes).length, 5);
});

test('go back, play another move, save: builds a branch', () => {
  let rep = createRepertoire('t', 'w');
  let line = playAll(rep, EMPTY_LINE, 'e2e4', 'e7e5', 'g1f3', 'b8c6');
  ({ rep, line } = saveLine(rep, line));
  line = { ...line, cursor: 2 }; // back to after 1...e5
  line = playAll(rep, line, 'f1c4', 'g8f6');
  assert.equal(line.entries.length, 4);
  assert.equal(unsavedCount(line), 2);
  ({ rep, line } = saveLine(rep, line));
  const e5 = line.entries[1].savedId!;
  assert.deepEqual(rep.nodes[e5].children.map((c) => rep.nodes[c].san), ['Nf3', 'Bc4']);
  // Replaying a saved move links to the saved node
  let again: EditorLine = { ...line, cursor: 2 };
  again = playAll(rep, again, 'g1f3');
  assert.equal(again.entries[2].savedId, rep.nodes[e5].children[0]);
  assert.equal(again.entries.length, 3);
  // and forward follows the saved main line
  again = forward(rep, again);
  assert.equal(again.entries[3].san, 'Nc6');
  assert.equal(toEnd(rep, { ...again, cursor: 0 }).cursor, 4);
});

test('playing the next move of the line keeps the rest', () => {
  const rep = createRepertoire('t', 'w');
  let line = playAll(rep, EMPTY_LINE, 'e2e4', 'e7e5', 'g1f3');
  line = { ...line, cursor: 1 };
  const same = playAll(rep, line, 'e7e5');
  assert.equal(same.entries, line.entries);
  assert.equal(same.cursor, 2);
});

test('discard keeps the saved start', () => {
  let rep = createRepertoire('t', 'w');
  let line = playAll(rep, EMPTY_LINE, 'd2d4');
  ({ rep, line } = saveLine(rep, line));
  line = playAll(rep, line, 'd7d5', 'c2c4');
  line = discardUnsaved(line);
  assert.equal(line.entries.length, 1);
  assert.equal(line.cursor, 1);
});
