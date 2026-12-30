/// <reference types="node" />
process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GOALS, activityWeek, addTo, cleanActivity, cleanGoals, countedSeconds, duration, mergeActivity } from '../src/lib/activity';
import { backupToText, createBackup, parseBackup } from '../src/lib/backup';
import { followedMoves } from '../src/lib/gameScan';
import { emptySide } from '../src/lib/groups';
import { PlayedGame, fetchPuzzles, parseGame, parsePuzzles } from '../src/lib/lichess';

const game = (at: string, speed: string, seconds?: number): PlayedGame => ({
  id: at, side: 'w', opponent: 'x', speed, playedAt: new Date(at).getTime(), seconds, result: 'win', sans: [], ucis: [], keys: [],
});
const now = new Date('2026-12-30T12:00:00'); // a Wednesday

test('time without a touch is only counted up to a limit', () => {
  assert.equal(countedSeconds(0, 10_000), 10);
  assert.equal(countedSeconds(0, 3_600_000), 90);
  assert.equal(countedSeconds(10_000, 0), 0);
});

test('a week adds up the app, Lichess and what was added by hand', () => {
  const activity = {
    '2026-12-27': { drill: 6000 },
    '2026-12-28': { drill: 600, repertoire: 300, rapid: 2, puzzles: 10, puzzleMinutes: 15 },
    '2026-12-30': { play: 120, blitz: 1 },
  };
  const games = [
    game('2026-12-28T10:00:00', 'rapid', 900),
    game('2026-12-29T10:00:00', 'classical', 1800),
    game('2026-12-29T11:00:00', 'blitz'),
    game('2026-12-29T12:00:00', 'correspondence', 900_000),
    game('2026-12-27T23:59:00', 'rapid', 700),
  ];
  const w = activityWeek(activity, games, { '2026-12-29': 7, '2026-12-20': 4 }, now);
  assert.deepEqual([w.drill, w.repertoire, w.play], [600, 300, 120]);
  assert.deepEqual(w.rapid, { games: 4, seconds: 2700 });
  assert.deepEqual(w.blitz, { games: 2, seconds: 0 });
  assert.deepEqual(w.puzzles, { count: 17, seconds: 900 });
  assert.equal(w.total, 600 + 300 + 120 + 2700 + 900);
  assert.equal(w.days.reduce((n, d) => n + d.seconds, 0), w.total);
  assert.deepEqual(w.days.map((d) => d.when), ['past', 'past', 'today', 'future', 'future', 'future', 'future']);
  const before = activityWeek(activity, games, {}, now, -1);
  assert.equal(before.days[6].key, '2026-12-27');
  assert.equal(before.total, 6700);
});

test('amounts added by hand never go below zero', () => {
  let a = addTo({}, 'd', 'puzzles', 5);
  a = addTo(addTo(a, 'd', 'puzzles', -5), 'd', 'puzzles', -5);
  assert.equal(a.d.puzzles, 0);
});

test('durations read naturally', () => {
  assert.deepEqual([0, 45 * 60, 3600, 4800].map(duration), ['0 min', '45 min', '1 h', '1 h 20 min']);
});

test('backups keep the training record and goals, and older ones still open', () => {
  const activity = { '2026-12-28': { drill: 60, puzzles: 5 } };
  const goals = { minutes: 30, mode: 'fixed' as const, days: 5, games: 2 };
  const back = parseBackup(backupToText(createBackup([emptySide('w')], '1', 1, { activity, goals })));
  assert.deepEqual(back.activity, activity);
  assert.deepEqual(back.goals, goals);
  const old = parseBackup(backupToText(createBackup([emptySide('w')], '1')));
  assert.deepEqual(old.activity, {});
  assert.equal(old.goals, undefined);
  assert.deepEqual(cleanActivity({ nonsense: { drill: 1 }, '2026-12-28': { drill: 'x', play: -4, blitz: 2, other: 3 } }), { '2026-12-28': { blitz: 2 } });
  assert.deepEqual(cleanGoals({ minutes: 7, mode: 'x', days: 9, games: 2 }), { ...DEFAULT_GOALS, games: 2 });
  assert.deepEqual(mergeActivity({ d: { drill: 5, rapid: 1 } }, { d: { drill: 3, blitz: 2 }, e: { play: 1 } }), { d: { drill: 5, rapid: 1, blitz: 2 }, e: { play: 1 } });
});

test("reads a game's length and the puzzles of each day from Lichess", async () => {
  const raw = { id: 'a', variant: 'standard', speed: 'rapid', createdAt: 1000, lastMoveAt: 601_000, moves: 'e4 e5', players: { white: { user: { id: 'me' } } } };
  assert.equal(parseGame(JSON.stringify(raw), 'Me')!.seconds, 600);
  assert.equal(parseGame(JSON.stringify({ ...raw, lastMoveAt: undefined }), 'me')!.seconds, undefined);
  const days = [{ interval: { start: Date.UTC(2026, 11, 28) }, puzzles: { score: { win: 5, loss: 2, draw: 0 } } }, { interval: { start: 1 }, games: {} }];
  assert.deepEqual(parsePuzzles(days), { '2026-12-28': 7 });
  assert.deepEqual(parsePuzzles({ error: 'x' }), {});
  const failing = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  assert.deepEqual(await fetchPuzzles('me', failing), {});
});

test('how long games follow the lines needs enough games to say', () => {
  const scan = (followedFor: number[]) => ({ departures: [], compared: 0, followed: 0, skipped: 0, followedFor });
  assert.equal(followedMoves(null), null);
  assert.equal(followedMoves(scan(Array(19).fill(5))), null);
  assert.deepEqual(followedMoves(scan(Array(30).fill(5))), { now: 5, before: null });
  assert.deepEqual(followedMoves(scan([...Array(20).fill(7), ...Array(20).fill(5)])), { now: 7, before: 5 });
});
