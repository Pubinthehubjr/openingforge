/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueLines } from '../src/lib/drill';
import { EXAMPLE_LINES, addExample } from '../src/lib/example';
import { deleteGroup, emptySide, groupsOf } from '../src/lib/groups';
import { isUserMove } from '../src/lib/repertoire';

test('the example is one opening with five lines, all ready to drill', () => {
  const rep = addExample(emptySide('w'), 0);
  const groups = groupsOf(rep);
  assert.deepEqual(groups.map((g) => [g.name, g.leaves.length]), [['Italian Game', EXAMPLE_LINES.length]]);
  assert.equal(dueLines(rep, 1).length, 5);
  assert.ok(groups[0].leaves.every((l) => isUserMove(rep, l)));
  // One move prepared in each position, adding it twice changes nothing, and removing it leaves nothing.
  for (const n of Object.values(rep.nodes)) assert.ok(n.children.filter((c) => isUserMove(rep, c)).length <= 1);
  assert.equal(Object.keys(addExample(rep, 5).nodes).length, Object.keys(rep.nodes).length);
  assert.equal(Object.keys(deleteGroup(rep, 'Italian Game').nodes).length, 1);
});
