/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { allLines } from '../src/lib/drill';
import { bringBack, Departure } from '../src/lib/gameScan';
import { emptySide } from '../src/lib/groups';
import { MAX_TASKS, PlanTask, makeTasks, remaining, taskLines, taskTitle } from '../src/lib/plan';
import { ROOT_ID, Repertoire, addMove, isUserMove } from '../src/lib/repertoire';
import { recordDrillAnswer } from '../src/lib/srs';
import { recordTrained } from '../src/lib/stats';

const NOW = Date.UTC(2026, 11, 29, 12);
const DAY = 86_400_000;

function add(rep: Repertoire, moves: string): Repertoire {
  const chess = new Chess();
  let id = ROOT_ID;
  for (const san of moves.split(' ')) {
    const m = chess.move(san);
    const res = addMove(rep, id, { from: m.from, to: m.to }, NOW)!;
    rep = res.rep;
    id = res.nodeId;
  }
  return rep;
}
const LINES = ['e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3', 'e4 c5 Nf3 d6 d4', 'e4 e6 d4 d5 Nc3', 'e4 c6 d4 d5 e5'];
const white = () => LINES.reduce(add, emptySide('w'));
const find = (rep: Repertoire, moves: string) => {
  let id = ROOT_ID;
  for (const san of moves.split(' ')) id = rep.nodes[id].children.find((c) => rep.nodes[c].san === san)!;
  return id;
};
/** Every move learned, and due `days` from now. */
const learned = (rep: Repertoire, days: number): Repertoire => ({
  ...rep,
  cards: Object.fromEntries(Object.entries(rep.cards).map(([id, c]) => [id, { ...c, due: NOW + days * DAY, interval: 5, reps: 3, lastReviewed: NOW - DAY }])),
});
const kinds = (tasks: PlanTask[]) => tasks.map((t) => t.kind);
const departure = (rep: Repertoire, at: string): Departure => ({
  key: at, side: 'w', by: 'you', nodeId: find(rep, at), uci: 'a2a3', sans: [], expected: rep.nodes[find(rep, at)].children,
  opening: 'Italian Game', games: [{ playedAt: NOW - 1000 } as never],
});

test('a plan puts missed and troublesome moves first, then reviews, in at most three tasks', () => {
  let rep = white();
  const spot = find(rep, 'e4 c5 Nf3');
  rep = { ...rep, cards: { ...rep.cards, [spot]: { ...rep.cards[spot], lapses: 3, rights: 0 } } };
  const gap = { side: 'w' as const, nodeId: find(rep, 'e4 e5 Nf3'), uci: 'g8f6', title: 'Petrov' };
  const tasks = makeTasks([rep, emptySide('b')], { minutes: 15, departures: [departure(rep, 'e4 e5 Nf3 Nc6 Bc4 Bc5')], gap, now: NOW });
  assert.deepEqual(kinds(tasks), ['missed', 'trouble', 'due']);
  assert.ok(tasks.length <= MAX_TASKS);
  assert.equal(taskTitle(tasks[0]), 'Drill 1 move you missed in your games');
});

test('a gap fills a free place, and with nothing due the oldest opening is drilled', () => {
  const rep = learned(white(), 5);
  const gap = { side: 'w' as const, nodeId: find(rep, 'e4 e5 Nf3'), uci: 'g8f6', title: 'Petrov' };
  assert.deepEqual(kinds(makeTasks([rep], { minutes: 15, gap, now: NOW })), ['gap', 'opening']);
  assert.deepEqual(kinds(makeTasks([rep], { minutes: 5, gap: null, now: NOW })), ['opening']);
  assert.deepEqual(makeTasks([emptySide('w')], { minutes: 15, gap: null, now: NOW }), []);
});

test('a longer day has more lines, never more than fit, and at least one', () => {
  let rep = emptySide('w');
  for (const a of ['e5', 'c5', 'e6', 'c6', 'd6', 'g6', 'Nf6', 'd5', 'b6', 'a6', 'Nc6', 'h6', 'f6', 'a5', 'h5', 'g5', 'f5', 'b5', 'Na6', 'Nh6']) {
    for (const [mine, theirs] of [['a3', 'a4'], ['h3', 'h4']] as const) for (const m of [mine, theirs]) rep = add(rep, `e4 ${a} ${m}`);
  }
  assert.ok(allLines(rep).length > 40);
  const count = (minutes: number) => makeTasks([rep], { minutes, gap: null, now: NOW })[0].targets.length;
  assert.ok(count(5) <= 30);
  assert.ok(count(1) >= 1 && count(1) < count(5));
});

test('a review is done line by line, or once its moves are no longer due', () => {
  let rep = white();
  const [task] = makeTasks([rep], { minutes: 15, gap: null, now: NOW });
  const n = task.targets.length;
  assert.equal(taskLines(task, [rep], NOW).length, n);
  rep = recordTrained(rep, task.targets[0].id, NOW + 1000);
  assert.equal(remaining(task, [rep], NOW + 1000).length, n - 1);
  assert.equal(taskLines(task, [rep], NOW + 1000).length, n - 1);
  assert.equal(remaining(task, [learned(rep, 3)], NOW + 1000).length, 0);
});

test('trouble spots and missed moves are done once each has been drilled, right or wrong, due or not', () => {
  let rep = learned(white(), 5);
  const spot = find(rep, 'e4 c5 Nf3');
  rep = { ...rep, cards: { ...rep.cards, [spot]: { ...rep.cards[spot], lapses: 3, rights: 0 } } };
  const at = 'e4 e5 Nf3 Nc6 Bc4 Bc5';
  const [missed, trouble] = makeTasks([rep], { minutes: 5, departures: [departure(rep, at)], gap: null, now: NOW });
  assert.deepEqual([missed.kind, trouble.kind], ['missed', 'trouble']);
  const line = taskLines(trouble, [rep], NOW)[0];
  assert.equal(line.path[line.path.length - 1], spot);
  assert.equal(remaining(trouble, [recordDrillAnswer(rep, spot, true, NOW + 5)], NOW + 5).length, 0);
  assert.equal(remaining(trouble, [recordDrillAnswer(rep, spot, false, NOW + 5)], NOW + 5).length, 0);

  const answer = rep.nodes[find(rep, at)].children[0];
  assert.ok(isUserMove(rep, answer));
  const back = bringBack(rep, [answer], NOW);
  assert.equal(remaining(missed, [back], NOW).length, 1);
  assert.equal(taskLines(missed, [back], NOW)[0].from, 6);
  assert.equal(remaining(missed, [recordDrillAnswer(back, answer, true, NOW + 5)], NOW + 5).length, 0);
});

test('a gap is done when its move has an answer, and deleted moves are not waited for', () => {
  const rep = learned(white(), 5);
  const nodeId = find(rep, 'e4 e5 Nf3');
  const [gap] = makeTasks([rep], { minutes: 15, gap: { side: 'w', nodeId, uci: 'g8f6', title: 'Petrov' }, now: NOW });
  assert.equal(remaining(gap, [rep]).length, 1);
  assert.equal(remaining(gap, [add(rep, 'e4 e5 Nf3 Nf6')]).length, 1);
  assert.equal(remaining(gap, [add(rep, 'e4 e5 Nf3 Nf6 Nxe5')]).length, 0);
  assert.equal(remaining(gap, [emptySide('w')]).length, 0);
});

test('changing how long you have keeps what was started', () => {
  const rep = white();
  const first = makeTasks([rep], { minutes: 5, gap: null, now: NOW });
  const again = makeTasks([rep], { minutes: 30, gap: { side: 'w', nodeId: find(rep, 'e4 e5 Nf3'), uci: 'g8f6', title: 'x' }, keep: first, now: NOW + 9 });
  assert.equal(again[0], first[0]);
  assert.deepEqual(kinds(again), ['due', 'gap']);
});

test('time to spare goes to lines that are not due, and never to the same ones twice', () => {
  let rep = learned(white(), 9);
  const due = find(rep, 'e4 c6 d4 d5 e5');
  rep = { ...rep, cards: { ...rep.cards, [due]: { ...rep.cards[due], due: NOW - DAY } } };
  const [first, extra] = makeTasks([rep], { minutes: 15, gap: null, now: NOW });
  assert.deepEqual([first.kind, extra.kind], ['due', 'opening']);
  assert.ok(!extra.targets.some((t) => first.targets.some((x) => x.id === t.id)));
  assert.deepEqual(kinds(makeTasks([rep], { minutes: 3, gap: null, now: NOW })), ['due']);
});
