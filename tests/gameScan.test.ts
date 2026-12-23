/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { bringBack, practisedSince, scanGames } from '../src/lib/gameScan';
import { emptySide } from '../src/lib/groups';
import { LichessError, MAX_PLIES, USER_AGENT, cleanUsername, fetchGames, gamesUrl, parseGame } from '../src/lib/lichess';
import { ROOT_ID, Repertoire, Side, addMove } from '../src/lib/repertoire';
import { recordDrillAnswer } from '../src/lib/srs';

function side(s: Side, ...lines: string[]): Repertoire {
  let rep = emptySide(s, 0);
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

let n = 0;
const raw = (moves: string, white: string, black: string, extra: object = {}) =>
  JSON.stringify({
    id: `game${String(++n).padStart(4, '0')}`,
    variant: 'standard',
    speed: 'blitz',
    createdAt: 1_000_000 + n,
    players: { white: { user: { id: white.toLowerCase(), name: white } }, black: { user: { id: black.toLowerCase(), name: black } } },
    moves,
    ...extra,
  });
const asWhite = (moves: string, extra?: object) => parseGame(raw(moves, 'Me', 'Them', extra), 'me')!;
const asBlack = (moves: string, extra?: object) => parseGame(raw(moves, 'Them', 'Me', extra), 'me')!;

test('finds where you played a different move, and what you had prepared', () => {
  const rep = side('w', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4');
  const { departures, compared, followed } = scanGames([rep], [asWhite('e4 e5 Nf3 Nc6 Bc4 Bc5')]);
  assert.equal(compared, 1);
  assert.equal(followed, 0);
  const [d] = departures;
  assert.equal(d.by, 'you');
  assert.equal(d.uci, 'f1c4');
  assert.deepEqual(d.sans, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
  assert.deepEqual(d.expected.map((id) => rep.nodes[id].san), ['Bb5']);
});

test('an unprepared reply is the opponent leaving, not you', () => {
  const { departures, followed } = scanGames([side('w', 'e4 e5 Nf3 Nc6 Bb5')], [asWhite('e4 c5 Nf3 d6')]);
  assert.equal(followed, 1);
  assert.equal(departures[0].by, 'opponent');
  assert.deepEqual(departures[0].sans, ['e4', 'c5']);
});

test('running out of prepared moves, or a short game, is not leaving', () => {
  const rep = side('w', 'e4 e5 Nf3 Nc6 Bb5');
  const r = scanGames([rep], [asWhite('e4 e5 Nf3 Nc6 Bb5 a6 Ba4'), asWhite('e4 e5')]);
  assert.deepEqual(r.departures, []);
  assert.equal(r.followed, 2);
});

test('another move order into a saved position counts as following it', () => {
  // The line is 1. d4 d5 2. c4 e6 3. Nc3; the game gets there by 1. c4 e6 2. d4 d5 3. Nc3.
  const rep = side('w', 'd4 d5 c4 e6 Nc3 Nf6 Bg5');
  assert.deepEqual(scanGames([rep], [asWhite('c4 e6 d4 d5 Nc3 Nf6 Bg5')]).departures, []);
  // Leaving after that is still found, at the right place.
  const [d] = scanGames([rep], [asWhite('c4 e6 d4 d5 Nc3 Nf6 Bf4')]).departures;
  assert.deepEqual(d.expected.map((id) => rep.nodes[id].san), ['Bg5']);
  assert.deepEqual(d.sans, ['c4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6', 'Bf4']);
});

test('any prepared alternative counts, and only the side you played is compared', () => {
  const white = side('w', 'e4 e5 Nf3', 'd4 d5 c4');
  const black = side('b', 'e4 c6 d4 d5');
  const r = scanGames([white, black], [asWhite('d4 d5 c4'), asBlack('e4 e5 Nf3')]);
  assert.equal(r.departures.length, 1);
  assert.equal(r.departures[0].side, 'b');
  assert.deepEqual(r.departures[0].expected.map((id) => black.nodes[id].san), ['c6']);
  // A side with no lines is skipped, not reported.
  const only = scanGames([white, emptySide('b', 0)], [asBlack('e4 e5')]);
  assert.deepEqual([only.compared, only.skipped, only.departures.length], [0, 1, 0]);
});

test('the same slip in several games is one entry, most repeated first', () => {
  const rep = side('w', 'e4 e5 Nf3 Nc6 Bb5');
  const { departures } = scanGames([rep], [asWhite('e4 e5 Nf3 Nc6 Bc4'), asWhite('e4 e5 Nf3 Nc6 Bc4 Nf6'), asWhite('e4 e5 Nc3')]);
  assert.deepEqual(departures.map((d) => d.games.length), [2, 1]);
  assert.ok(departures[0].games[0].playedAt > departures[0].games[1].playedAt);
});

test('missed moves come back now, once, and count as practised after a drill', () => {
  let rep = side('w', 'e4 e5 Nf3 Nc6 Bb5');
  const game = asWhite('e4 e5 Nf3 Nc6 Bc4', { createdAt: 5_000 });
  const [d] = scanGames([rep], [game]).departures;
  const [id] = d.expected;
  rep = recordDrillAnswer(rep, id, true, 1_000); // learned before the game
  assert.equal(practisedSince(rep, d), false);
  const back = bringBack(rep, d.expected, 6_000);
  assert.equal(back.cards[id].due, 6_000);
  assert.equal(back.cards[id].lapses, 1);
  assert.equal(practisedSince(back, d), false);
  assert.equal(bringBack(back, d.expected, 7_000), back);
  assert.equal(practisedSince(recordDrillAnswer(back, id, true, 8_000), d), true);
});

test('reads Lichess games: side, result, opponent, and only standard chess', () => {
  const g = asBlack('e4 c5', { winner: 'black' });
  assert.deepEqual([g.side, g.result, g.opponent, g.ucis.join(), g.keys.length], ['b', 'win', 'Them', 'e2e4,c7c5', 3]);
  assert.equal(asWhite('e4 c5', { winner: 'black' }).result, 'loss');
  assert.equal(asWhite('e4 c5').result, 'draw');
  assert.equal(parseGame(raw('e4', 'Me', 'Them', { variant: 'chess960' }), 'me'), null);
  assert.equal(parseGame(raw('e4', 'Me', 'Them', { initialFen: 'x' }), 'me'), null);
  assert.equal(parseGame(raw('', 'Me', 'Them'), 'me'), null);
  assert.equal(parseGame(raw('e4', 'A', 'B'), 'me'), null);
  assert.equal(asWhite(Array(20).fill('Nf3 Nf6 Ng1 Ng8').join(' ')).sans.length, MAX_PLIES);
});

test('usernames: accepts @name and profile links, rejects nonsense', () => {
  assert.equal(cleanUsername(' @Some_Player-1 '), 'Some_Player-1');
  assert.equal(cleanUsername('https://lichess.org/@/Some_Player/all'), 'Some_Player');
  for (const bad of ['', 'a', 'two words', 'x@y.com', '../api']) assert.equal(cleanUsername(bad), null);
  assert.match(gamesUrl('me', { max: 100, bullet: false }), /perfType=blitz,rapid,classical,correspondence$/);
  assert.match(gamesUrl('me', { max: 100, bullet: true, since: 5 }), /bullet&since=5$/);
});

test('download: identifies the app, and explains each failure', async () => {
  const reply = (status: number, body = '') => (async () => new Response(body, { status })) as unknown as typeof fetch;
  const opts = { max: 10, bullet: false };
  let sent: Record<string, string> = {};
  const ok = (async (_u: string, init: { headers: Record<string, string> }) => {
    sent = init.headers;
    return new Response(raw('e4 e5', 'Me', 'Them') + '\n' + raw('d4', 'Me', 'Them') + '\n');
  }) as unknown as typeof fetch;
  assert.equal((await fetchGames('Me', opts, undefined, ok)).length, 2);
  assert.equal(sent['User-Agent'], USER_AGENT);
  assert.deepEqual(await fetchGames('Me', opts, undefined, reply(200)), []);
  const fails = async (get: typeof fetch, why: RegExp) =>
    assert.rejects(fetchGames('Me', opts, undefined, get), (e) => e instanceof LichessError && why.test(e.message));
  await fails(reply(404), /spelling/);
  await fails(reply(429), /slow down/);
  await fails(reply(500), /error 500/);
  await fails(reply(200, '{"id":"cut'), /cut short/);
  await fails((async () => { throw new TypeError('Network request failed'); }) as unknown as typeof fetch, /internet/);
});
