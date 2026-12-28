/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Chess } from 'chess.js';
import { AppBook } from '../src/book/appBook';
import { answerFor, fillGap, gapFen, sanAt } from '../src/book/fillGap';
import { findGaps } from '../src/book/gaps';
import { patient } from '../src/engine/patient';
import { emptySide } from '../src/lib/groups';
import type { Evaluate } from '../src/lib/mistakes';
import { ROOT_ID, Repertoire, addMove, deleteNode } from '../src/lib/repertoire';

const buf = gunzipSync(readFileSync(join(__dirname, 'fixtures', 'book-sample.ofb.gz')));
const book = new AppBook({ size: buf.length, read: (o, n) => buf.subarray(o, Math.min(buf.length, o + n)) });
const lookup = (fen: string) => book.movesFromFen(fen);
/** An engine with no complaints. */
const calm: Evaluate = async () => ({ cp: 0, best: 'a2a3', line: [] });

function withLines(...lines: string[]): Repertoire {
  let rep = emptySide('b', 0);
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

test('filling a gap closes it, and deleting what was added brings it back', async () => {
  const rep = withLines('e4 c6 d4 d5 e5 Bf5');
  const gaps = findGaps(rep, lookup);
  const gap = gaps.find((g) => g.sans.join(' ') === 'e4 c6 d4 d5 exd5')!;
  const uci = (await answerFor(rep, gapFen(rep, gap), lookup, calm))!;
  assert.equal(sanAt(gapFen(rep, gap), uci), 'cxd5');
  const filled = fillGap(rep, gap, uci, 0)!;
  const after = findGaps(filled.rep, lookup);
  assert.ok(!after.some((g) => g.sans.join(' ') === 'e4 c6 d4 d5 exd5'));
  assert.equal(Object.keys(filled.rep.cards).length, Object.keys(rep.cards).length + 1);
  assert.deepEqual(findGaps(deleteNode(filled.rep, filled.added, 0), lookup), gaps);
});

test('a missing move of your own is filled too, and undone without losing the reply', async () => {
  const rep = withLines('e4 c6 d4');
  const gap = findGaps(rep, lookup).find((g) => g.kind === 'yourMove')!;
  const filled = fillGap(rep, gap, (await answerFor(rep, gapFen(rep, gap), lookup, calm))!, 0)!;
  assert.ok(!findGaps(filled.rep, lookup).some((g) => g.kind === 'yourMove'));
  assert.deepEqual(Object.keys(deleteNode(filled.rep, filled.added, 0).nodes), Object.keys(rep.nodes));
});

test('your own answer to the same position comes first, without the engine', async () => {
  // 1. d4 c6 2. e4 reaches the position after 1. e4 c6 2. d4, where this player has 2...g6.
  const rep = withLines('e4 c6 d4 g6', 'd4 c6 c4 d5');
  const gap = { kind: 'reply' as const, nodeId: rep.nodes[rep.nodes[ROOT_ID].children[1]].children[0], uci: 'e2e4', sans: [], chance: 1 };
  const never: Evaluate = async () => assert.fail('the engine was asked');
  assert.equal(sanAt(gapFen(rep, gap), (await answerFor(rep, gapFen(rep, gap), lookup, never))!), 'g6');
});

test('nothing is suggested without a book position, or once the engine is taken over', async () => {
  const rep = withLines('e4 c6 d4');
  const fen = gapFen(rep, findGaps(rep, lookup).find((g) => g.kind === 'yourMove')!);
  assert.equal(await answerFor(rep, fen, () => null, calm), undefined);
  assert.equal(await answerFor(rep, fen, lookup, async () => null), null);
});

test('a silent engine is asked three times, and not at all once nobody is waiting', async () => {
  let asked = 0;
  const silent: Evaluate = async () => {
    asked++;
    throw new Error('no answer');
  };
  await assert.rejects(patient(silent, () => true)('', { depth: 1 }));
  assert.equal(asked, 3);
  assert.equal(await patient(silent, () => false)('', { depth: 1 }), null);
  assert.equal(asked, 3);
});
