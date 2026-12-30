/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { GoalInputs, PlanDays, dailyGoal, paceOf, shownGoal, weeklyGoals } from '../src/lib/dailyGoal';
import { emptySide } from '../src/lib/groups';
import { addDays, dayKey } from '../src/lib/practice';
import { ROOT_ID, Repertoire, addMove, newCard } from '../src/lib/repertoire';
import { review } from '../src/lib/srs';
import { dateOf } from '../src/lib/tournament';

const TODAY = '2026-12-30';
const NOW = dateOf(TODAY).getTime();
const DAY = 86_400_000;
const ago = (n: number) => dayKey(addDays(dateOf(TODAY), -n));

/** This many lines of 14 moves each: 28 seconds a line. */
function lines(n: number): Repertoire {
  let rep = emptySide('w', 0);
  for (let i = 0; i < n; i++) {
    const chess = new Chess();
    let id = ROOT_ID;
    for (let ply = 0; ply < 14; ply++) {
      const moves = chess.moves({ verbose: true });
      const m = moves[(ply === 1 ? i % moves.length : ply === 3 ? Math.floor(i / 20) : ply * 3) % moves.length];
      chess.move(m);
      const res = addMove(rep, id, { from: m.from, to: m.to, promotion: m.promotion }, 0)!;
      rep = res.rep;
      id = res.nodeId;
    }
  }
  return rep;
}
const cards = (rep: Repertoire, change: object): Repertoire => ({ ...rep, cards: Object.fromEntries(Object.entries(rep.cards).map(([id, c]) => [id, { ...c, ...change }])) });
const known = (n: number) => cards(lines(n), { due: NOW - 1, interval: 5, reps: 3, lastReviewed: NOW - 6 * DAY });
const history = (minutes: number, done: boolean[], nudge?: -1 | 1): PlanDays => Object.fromEntries(done.map((d, i) => [ago(i + 1), { minutes, done: d, nudge }]));
const goal = (change: Partial<GoalInputs>) =>
  dailyGoal({ today: TODAY, now: NOW, limit: 30, mode: 'adaptive', reps: [known(60)], activity: {}, practice: {}, days: {}, missed: 0, tournament: null, ...change });

test('a fixed goal is the same every day, whatever happens', () => {
  for (const change of [{}, { days: history(20, [false, false, false]) }, { reps: [known(1)] }, { nudge: -1 as const }]) {
    assert.equal(goal({ mode: 'fixed', limit: 20, ...change }).minutes, 20);
  }
});

test('an adaptive goal never passes the limit, nor asks for less than five minutes', () => {
  for (const limit of [5, 10, 15, 60]) {
    for (const nudge of [-1, undefined, 1] as const) {
      for (const days of [{}, history(limit, Array(7).fill(true)), history(limit, Array(7).fill(false))]) {
        const { minutes } = goal({ limit, nudge, days });
        assert.ok(minutes >= 5 && minutes <= limit, `${minutes} of ${limit}`);
      }
    }
  }
});

test('it starts gently, and is short when little is due', () => {
  assert.equal(goal({}).minutes, 10);
  const little = goal({ reps: [known(3)] });
  assert.equal(little.minutes, 5);
  assert.equal(little.reason, '3 lines to review.');
  assert.match(goal({ reps: [cards(lines(3), { due: NOW + 9 * DAY })] }).reason, /Nothing is due/);
});

test('it grows after finished plans and shrinks after missed ones', () => {
  const up = goal({ days: history(12, [true, true, false, true, true]) });
  assert.equal(up.minutes, 14);
  assert.match(goal({ days: history(12, [true, true, false, true, true]), reps: [cards(lines(60), { due: NOW - 1 })] }).reason, /new lines, a few at a time/);
  const spent = Object.fromEntries([1, 2, 3, 4].map((n) => [ago(n), { drill: 480 }]));
  const down = goal({ days: history(16, [false, false, false, false]), activity: spent });
  assert.equal(down.minutes, 6, 'eight minutes were managed, so a little under that');
  assert.match(goal({ days: { [ago(12)]: { minutes: 12, done: true } }, reps: [known(5)] }).reason, /get you going again/);
});

test('six finished in a row earn a lighter day', () => {
  const g = goal({ days: history(12, Array(6).fill(true)) });
  assert.match(g.reason, /lighter day after 6/);
  assert.ok(g.minutes <= 7);
  assert.equal(goal({ days: history(5, Array(6).fill(true)), reps: [known(3)] }).reason, '3 lines to review.', 'nothing to lighten');
});

test('the day before a tournament is light, and so is the day itself', () => {
  const at = (n: number) => goal({ days: history(20, [true, true, false, true]), tournament: { name: 'x', day: ago(-n) } });
  assert.ok(at(20).minutes > goal({ days: history(20, [true, true, false, true]) }).minutes, 'more while there is time to learn');
  assert.ok(at(1).minutes <= 8 && at(0).minutes <= 8);
  assert.match(at(1).reason, /before your tournament/);
});

test('with too many reviews waiting it says so, but new lines are not falling behind', () => {
  const behind = goal({ reps: [known(100)] });
  assert.equal(behind.behind, true);
  assert.match(behind.reason, /Nothing new until you catch up/);
  const fresh = goal({ reps: [cards(lines(100), { due: NOW - 1 })] });
  assert.equal(fresh.behind, false);
  assert.match(fresh.reason, /new lines, a few at a time/);
});

test('asking for less or more changes today, and later days a little', () => {
  assert.ok(goal({ nudge: -1 }).minutes < goal({}).minutes);
  assert.equal(goal({ nudge: 1 }).minutes, 15);
  assert.equal(goal({ nudge: 1, reps: [known(1)] }).minutes, 10, 'more even if little is due');
  const base = goal({ days: history(12, [true, false, true, false]) }).minutes;
  assert.ok(goal({ days: history(12, [true, false, true, false], 1) }).minutes > base);
});

test('a day with little to do says so, and does not count against managing more', () => {
  const g = goal({ nudge: 1, reps: [known(1)] });
  assert.equal(shownGoal(g, 10), g);
  assert.deepEqual(shownGoal(g, 9, 1), { minutes: 9, reason: g.reason });
  assert.deepEqual(shownGoal(g, 3, 1), { minutes: 3, reason: "That's everything worth doing today." });
  assert.equal(shownGoal(g, 3).reason, g.reason);
  const short = Object.fromEntries([1, 2, 3].map((n) => [ago(n), { minutes: 5, able: 14, done: true }]));
  assert.equal(goal({ days: short }).minutes, 14);
});

test("the user's own speed is used once there is enough to go by", () => {
  const reps = [lines(3)];
  const practice = { [TODAY]: 10, [ago(1)]: 15, [ago(5)]: 40 };
  assert.equal(paceOf(reps, {}, practice, TODAY), 2);
  assert.equal(paceOf(reps, { [TODAY]: { drill: 420 }, [ago(1)]: { drill: 630 } }, practice, TODAY), 3);
  assert.equal(paceOf(reps, { [TODAY]: { drill: 420 } }, practice, TODAY), 2, 'too few lines');
});

test('weekly goals follow what is usual, and how the lines hold up in games', () => {
  const now = dateOf(TODAY);
  assert.deepEqual(weeklyGoals({}, null, now), { days: 4, games: 3 });
  const five = Object.fromEntries([7, 8, 9, 10, 11].map((n) => [dayKey(addDays(new Date(2026, 11, 28 + 6, 12), -n)), 1]));
  assert.equal(weeklyGoals(five, null, now).days, 6);
  assert.equal(weeklyGoals({}, { compared: 20, followed: 5 }, now).games, 2);
  assert.equal(weeklyGoals({}, { compared: 20, followed: 18 }, now).games, 5);
});

test('one miss of a well-known move costs part of its interval, and a second all of it', () => {
  const card = { ...newCard(NOW), interval: 30, reps: 6, ease: 2.5 };
  const missed = review(card, false, NOW);
  assert.deepEqual([missed.interval, missed.reps, missed.was], [0, 0, 30]);
  const back = review(missed, true, NOW);
  assert.equal(back.interval, 12);
  assert.equal(back.was, undefined);
  assert.ok(review(back, true, NOW).interval > 20, 'and it grows on from there');
  assert.equal(review(review(missed, false, NOW), true, NOW).interval, 1);
  assert.equal(review(review({ ...card, interval: 5 }, false, NOW), true, NOW).interval, 1, 'not well known yet');
});
