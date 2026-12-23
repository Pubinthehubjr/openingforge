/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import {
  deleteGroup,
  emptySide,
  groupKey,
  groupStart,
  groupView,
  groupsOf,
  mergeBySide,
  openingGroups,
  openingFen,
  parseKey,
} from '../src/lib/groups';
import { cardOf, cardOfLine, familyOf, lineOpening, openingName } from '../src/lib/openings';
import { ROOT_ID, Repertoire, addMove, createRepertoire, pathTo, setComment } from '../src/lib/repertoire';
import { extendLine, recordDrillAnswer } from '../src/lib/srs';
import { trainingSummary } from '../src/lib/stats';

/** Adds a line given in SAN from the start, returning the repertoire and the last move's node id. */
function line(rep: Repertoire, sans: string, now = 0): { rep: Repertoire; id: string } {
  const chess = new Chess();
  let id = ROOT_ID;
  for (const san of sans.split(' ')) {
    const m = chess.move(san);
    const res = addMove(rep, id, { from: m.from, to: m.to, promotion: m.promotion }, now)!;
    rep = res.rep;
    id = res.nodeId;
  }
  return { rep, id };
}

const lines = (rep: Repertoire, ...all: string[]) => all.reduce((r, l) => line(r, l).rep, rep);
const fensOf = (sans: string) => {
  const c = new Chess();
  return sans.split(' ').map((s) => (c.move(s), c.fen()));
};

test('positions are named whatever the move order', () => {
  assert.equal(openingName(new Chess().fen()), undefined);
  assert.equal(lineOpening(fensOf('e4 c6')), 'Caro-Kann Defense');
  assert.equal(lineOpening(fensOf('e4 c6 d4 d5 e5')), 'Caro-Kann Defense: Advance Variation');
  // The Nimzo-Indian, reached by two different move orders.
  const a = lineOpening(fensOf('d4 Nf6 c4 e6 Nc3 Bb4'));
  assert.equal(a, lineOpening(fensOf('c4 e6 Nc3 Nf6 d4 Bb4')));
  assert.equal(familyOf(a!), 'Nimzo-Indian Defense');
  // The last named position counts, even if later moves have no name.
  assert.equal(lineOpening(fensOf('e4 c6 d4 d5 e5 Bf5 h4 h5 a3 a6')), lineOpening(fensOf('e4 c6 d4 d5 e5 Bf5 h4 h5')));
});

test('well-known systems are openings of their own', () => {
  assert.equal(familyOf('Queen\'s Pawn Game: Accelerated London System'), 'London System');
  assert.equal(familyOf('Indian Defense: London System'), 'London System');
  assert.equal(familyOf(lineOpening(fensOf('d4 d5 Bf4'))!), 'London System');
  assert.equal(familyOf(lineOpening(fensOf('d4 Nf6 Bf4'))!), 'London System');
  assert.equal(familyOf('Sicilian Defense: Najdorf Variation'), 'Sicilian Defense');
  assert.equal(familyOf('Italian Game'), 'Italian Game');
});

test('lines are grouped by opening, sharing their common moves', () => {
  const rep = lines(
    emptySide('w'),
    'e4 e5 Nf3 Nc6 Bc4',
    'e4 c5 Nf3',
    'e4 e5 Nf3 Nc6 Bc4 Bc5 c3',
    'd4 d5 Bf4',
  );
  const groups = groupsOf(rep);
  assert.deepEqual(groups.map((g) => [g.name, g.leaves.length]), [
    ['Italian Game', 1],
    ['Sicilian Defense', 1],
    ['London System', 1],
  ]);
  const e4 = rep.nodes[ROOT_ID].children[0];
  assert.ok(groups[0].nodes.has(e4) && groups[1].nodes.has(e4) && !groups[2].nodes.has(e4));
  // A group's view has only its own moves and cards, so drills stay in that opening.
  const sicilian = groupView(rep, groups[1]);
  assert.equal(Object.keys(sicilian.cards).length, 2); // e4 and Nf3
  for (let i = 0; i < 10; i++) {
    const ids = extendLine(sicilian, ROOT_ID, 0);
    assert.deepEqual(ids.map((id) => rep.nodes[id].san), ['e4', 'c5', 'Nf3']);
  }
  // Every first move has a name, so "Other lines" is only for damaged data; it sorts last.
  assert.equal(lineOpening(fensOf('h4')) !== undefined, true);
});

test('an opening played as both colours has the colour in its title', () => {
  const white = lines(emptySide('w'), 'e4 e5 Nf3 Nf6', 'e4 c5');
  const black = lines(emptySide('b'), 'e4 e5 Nf3 Nf6', 'e4 c6');
  assert.deepEqual(openingGroups([white, black]).map((g) => g.title), [
    "Petrov's Defense (White)", 'Sicilian Defense', "Petrov's Defense (Black)", 'Caro-Kann Defense',
  ]);
  assert.equal(openingGroups([white])[0].title, "Petrov's Defense");
});

test('a group opens where its lines part ways', () => {
  const rep = lines(emptySide('b'), 'e4 c6 d4 d5 e5', 'e4 c6 d4 d5 Nc3 dxe4', 'd4 d5 c4 c6');
  const caro = groupsOf(rep).find((g) => g.name === 'Caro-Kann Defense')!;
  assert.deepEqual(pathTo(rep, groupStart(rep, caro)).map((n) => n.san), ['e4', 'c6', 'd4', 'd5']);
  const slav = groupsOf(rep).find((g) => g.name === 'Slav Defense')!;
  assert.equal(groupStart(rep, slav), slav.leaves[0]);
});

test('deleting an opening keeps moves other openings use', () => {
  let rep = lines(emptySide('w'), 'e4 e5 Nf3 Nc6 Bc4', 'e4 c5 Nf3 d6 d4');
  rep = deleteGroup(rep, 'Sicilian Defense', 5);
  assert.deepEqual(groupsOf(rep).map((g) => g.name), ['Italian Game']);
  const sans = Object.values(rep.nodes).map((n) => n.san).sort();
  assert.deepEqual(sans, ['', 'Bc4', 'Nc6', 'Nf3', 'e4', 'e5']);
  assert.equal(Object.keys(rep.cards).length, 3);
  for (const n of Object.values(rep.nodes)) for (const c of n.children) assert.ok(rep.nodes[c]);
  assert.equal(deleteGroup(rep, 'Nothing', 6), rep);
});

test('old named repertoires merge into one per side, keeping practice and notes', () => {
  let italian = createRepertoire('Italian', 'w', 1);
  italian = line(italian, 'e4 e5 Nf3 Nc6 Bc4').rep;
  const e4Italian = italian.nodes[ROOT_ID].children[0];
  italian = recordDrillAnswer(italian, e4Italian, true, 10);
  italian = setComment(italian, e4Italian, 'Best by test');
  let scotch = createRepertoire('Scotch', 'w', 2);
  scotch = line(scotch, 'e4 e5 Nf3 Nc6 d4').rep;
  const e4Scotch = scotch.nodes[ROOT_ID].children[0];
  scotch = setComment(scotch, e4Scotch, 'Open games');
  const london = line(createRepertoire('London', 'w', 3), 'd4 d5 Bf4').rep;
  const caro = line(createRepertoire('Caro', 'b', 4), 'e4 c6 d4 d5 e5 Bf5').rep;

  const merged = mergeBySide([caro, london, scotch, italian], 100);
  assert.deepEqual(merged.map((r) => [r.id, r.side]), [['w', 'w'], ['b', 'b']]);
  const [w, b] = merged;
  assert.deepEqual(groupsOf(w).map((g) => g.name), ['Italian Game', 'Scotch Game', 'London System']);
  assert.deepEqual(groupsOf(b).map((g) => g.name), ['Caro-Kann Defense']);
  // White moves: e4 Nf3 Bc4 d4 (Scotch) d4 Bf4 (London) = 6 cards; 1. e4 keeps its practice.
  assert.equal(Object.keys(w.cards).length, 6);
  const e4 = w.nodes[ROOT_ID].children.find((c) => w.nodes[c].san === 'e4')!;
  assert.equal(w.cards[e4].reps, 1);
  assert.equal(w.nodes[e4].comment, 'Best by test\n\nOpen games');
  assert.equal(Object.keys(b.cards).length, 3);
  // Already merged: unchanged, and empty stays empty.
  assert.equal(mergeBySide(merged), merged);
  assert.deepEqual(mergeBySide([]), []);
});

test('groups across both sides, with keys the screens use', () => {
  const w = lines(emptySide('w'), 'e4 e5 Nf3 Nc6 Bc4', 'd4 d5 Bf4');
  const b = lines(emptySide('b'), 'e4 c6');
  const all = openingGroups([b, w]);
  assert.deepEqual(all.map((g) => g.key), ['w:Italian Game', 'w:London System', 'b:Caro-Kann Defense']);
  assert.deepEqual(parseKey('w:Italian Game'), { side: 'w', name: 'Italian Game' });
  assert.deepEqual(parseKey(groupKey('b')), { side: 'b' });
  assert.equal(parseKey('r123'), null);
  // The home screen lists due moves by opening, with totals from the whole sides.
  const s = trainingSummary([w, b], 1, all.map((g) => g.view));
  assert.equal(s.total, 6); // White: e4 Nf3 Bc4 d4 Bf4; Black: c6
  assert.deepEqual(s.dueRepertoires.map((d) => [d.rep.name, d.due]), [
    ['Italian Game', 3],
    ['London System', 2],
    ['Caro-Kann Defense', 1],
  ]);
});

test('the Queen\'s Gambit is one card, but Black\'s Slav is its own', () => {
  const card = (moves: string, side: 'w' | 'b') => cardOf(lineOpening(fensOf(moves))!, side);
  const lines = ['d4 d5 c4', 'd4 d5 c4 dxc4', 'd4 d5 c4 e6 Nc3 Nf6', 'd4 d5 c4 e6 Nc3 c5', 'd4 d5 c4 c6', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6'];
  assert.deepEqual([...new Set(lines.map((l) => card(l, 'w')))], ["Queen's Gambit"]);
  assert.deepEqual(lines.map((l) => card(l, 'b')), [...Array(4).fill("Queen's Gambit"), 'Slav Defense', 'Slav Defense']);
  assert.equal(card('d4 Nf6 c4 e6 Nc3 Bb4', 'w'), 'Nimzo-Indian Defense');
  assert.equal(card('e4 e6 d4 d5 Nd2', 'b'), 'French Defense');
});

test('close relatives share a card', () => {
  assert.equal(cardOf("King's Gambit Accepted: Fischer Defense", 'w'), "King's Gambit");
  assert.equal(cardOf('Benko Gambit Declined', 'b'), 'Benko Gambit');
  assert.equal(cardOf('Neo-Grünfeld Defense: Classical Variation', 'b'), 'Grünfeld Defense');
  assert.equal(cardOf("King's Indian Attack, with e6", 'w'), "King's Indian Attack");
  assert.equal(cardOf('Vienna Gambit, with Max Lange Defense: Knight Variation', 'w'), 'Vienna Game');
  assert.equal(cardOf("Queen's Pawn Game: London System", 'w'), 'London System');
});

test('a card shows where its opening first gets its name', () => {
  const rep = lines(emptySide('w', 0), 'd4 d5 c4 dxc4 e4', 'd4 d5 c4 c6 Nf3', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 'd4 d5 Bf4 Nf6');
  const fen = (name: string) => openingFen(rep, groupsOf(rep).find((g) => g.name === name)!);
  assert.equal(fen("Queen's Gambit"), fensOf('d4 d5 c4').at(-1));
  assert.equal(fen('Italian Game'), fensOf('e4 e5 Nf3 Nc6 Bc4').at(-1));
  assert.equal(fen('London System'), fensOf('d4 d5 Bf4').at(-1));
  const black = lines(emptySide('b', 0), 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6');
  assert.equal(openingFen(black, groupsOf(black)[0]), fensOf('d4 d5 c4 c6').at(-1));
});

test('the Four Knights goes with the Petrov only when reached through it', () => {
  assert.equal(cardOfLine(fensOf('e4 e5 Nf3 Nf6 Nc3 Nc6'), 'w'), "Petrov's Defense");
  assert.equal(cardOfLine(fensOf('e4 e5 Nf3 Nf6 Nc3'), 'w'), "Petrov's Defense");
  assert.equal(cardOfLine(fensOf('e4 e5 Nf3 Nc6 Nc3 Nf6'), 'w'), 'Four Knights Game');
  const rep = lines(emptySide('w', 0), 'e4 e5 Nf3 Nf6 Nxe5 d6', 'e4 e5 Nf3 Nf6 Nc3 Nc6 Bb5');
  assert.deepEqual(groupsOf(rep).map((g) => g.name), ["Petrov's Defense"]);
});
