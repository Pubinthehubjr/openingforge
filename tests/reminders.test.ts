/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptySide } from '../src/lib/groups';
import { DEFAULT_REMINDER, planReminders, reminderText } from '../src/lib/reminders';
import { CardState, ROOT_ID, Repertoire, addMove } from '../src/lib/repertoire';

const DAY = 86_400_000;
const card = (due: number): CardState => ({ due, interval: 1, ease: 2.5, reps: 1, lapses: 0 });

/** One White line (a first move) for each due date. */
function withDues(...dues: number[]): Repertoire {
  let rep = emptySide('w');
  dues.forEach((due, i) => {
    const res = addMove(rep, ROOT_ID, { from: `${'abcdefgh'[i]}2`, to: `${'abcdefgh'[i]}4` })!;
    rep = { ...res.rep, cards: { ...res.rep.cards, [res.nodeId]: card(due) } };
  });
  return rep;
}

const on = { ...DEFAULT_REMINDER, enabled: true }; // 6 pm

test('off means no reminders', () => {
  const now = new Date(2026, 11, 22, 9, 0);
  assert.deepEqual(planReminders([withDues(now.getTime())], DEFAULT_REMINDER, now), []);
});

test("each day's reminder counts the lines due by then, and days with none are skipped", () => {
  const now = new Date(2026, 11, 22, 9, 0); // 9 am
  const today6pm = new Date(2026, 11, 22, 18, 0).getTime();
  const rep = withDues(now.getTime() - 1000, today6pm - 1, today6pm + 2 * DAY + 5, today6pm + 2 * DAY + 10);
  const plan = planReminders([rep], on, now);
  // Today 2 due; tomorrow still 2 (nothing new, but 2 are still waiting); day after 4 (2 more at 6:00:00.005 pm count from the next day).
  assert.deepEqual(plan.map((p) => [p.date.getDate(), p.date.getHours(), p.due]).slice(0, 4), [
    [22, 18, 2],
    [23, 18, 2],
    [24, 18, 2],
    [25, 18, 4],
  ]);
  assert.equal(plan.length, 7);
  assert.equal(plan[0].body, '2 lines to review · about 1 min');
});

test("today's time already passed: start tomorrow; nothing due ever: no reminders", () => {
  const now = new Date(2026, 11, 22, 19, 0);
  const plan = planReminders([withDues(now.getTime())], on, now);
  assert.equal(plan[0].date.getDate(), 23);
  assert.deepEqual(planReminders([withDues(now.getTime() + 30 * DAY)], on, now), []);
  assert.deepEqual(planReminders([emptySide('b')], on, now), []);
});

test('reminder wording', () => {
  assert.equal(reminderText(1, 1).body, '1 line to review · about 1 min');
  assert.equal(reminderText(30, 4).body, '30 lines to review · about 4 min');
});
