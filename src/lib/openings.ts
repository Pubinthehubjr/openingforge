import OPENINGS from '../data/openings.json';

/**
 * Opening names from the Lichess opening list (public domain, CC0), built by
 * scripts/openings/build.mjs. Keyed by position, so a line is named however its moves were ordered.
 */
const names = OPENINGS as Record<string, string>;

const positionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

/** The name of this exact position, such as "Caro-Kann Defense: Advance Variation", if it has one. */
export function openingName(fen: string): string | undefined {
  return names[positionKey(fen)];
}

/**
 * Systems players think of as openings of their own, though the list files them under a general
 * opening ("Queen's Pawn Game: London System", "Indian Defense: London System").
 */
const SYSTEMS: [RegExp, string][] = [
  [/London System/, 'London System'],
  [/^Colle System/, 'Colle System'],
  [/^Torre Attack/, 'Torre Attack'],
  [/^Stonewall Attack/, 'Stonewall Attack'],
  [/^Veresov/, 'Veresov Attack'],
  [/^Barry Attack/, 'Barry Attack'],
  [/^Budapest Gambit/, 'Budapest Gambit'],
];

/**
 * The opening a name belongs to: the part before the colon, such as "Caro-Kann Defense", or the
 * system it names, such as "London System".
 */
export function familyOf(name: string): string {
  const i = name.indexOf(':');
  if (i === -1) return name;
  const variation = name.slice(i + 1).trim();
  for (const [re, family] of SYSTEMS) if (re.test(variation)) return family;
  return name.slice(0, i);
}

/** Openings shown on one card together. The first match wins; `side` limits a rule to one colour. */
const CARDS: { is: RegExp; card: string; side?: 'w' | 'b' }[] = [
  // The Slav is Black's own choice of defence, so it stays apart from the Queen's Gambit for Black.
  { is: /^(Semi-)?Slav Defense/, card: 'Slav Defense', side: 'b' },
  { is: /^(Queen's Gambit|(Semi-)?Slav Defense|Tarrasch Defense)/, card: "Queen's Gambit" },
  { is: /^Neo-Grünfeld/, card: 'Grünfeld Defense' },
  { is: /^(Pseudo )?Queen's Indian/, card: "Queen's Indian Defense" },
  { is: /^Queen's Pawn/, card: "Queen's Pawn Game" },
  { is: /^King's Pawn/, card: "King's Pawn Game" },
  { is: /^Vienna/, card: 'Vienna Game' },
  { is: /^(Richter-)?Veresov/, card: 'Veresov Attack' },
];

/**
 * The opening card a name goes on. Broader than familyOf: the Queen's Gambit Accepted and Declined, say,
 * share a card, and so do any opening's own accepted, declined and "with ..." versions.
 */
export function cardOf(name: string, side: 'w' | 'b'): string {
  const family = familyOf(name);
  for (const c of CARDS) if (c.is.test(family) && (!c.side || c.side === side)) return c.card;
  return family.replace(/,? with .*$/, '').replace(/ (Accepted|Declined)$/, '');
}

/** Openings that go on the Petrov's card when a line reaches them through it (1. e4 e5 2. Nf3 Nf6). */
const FROM_PETROV = ['Four Knights Game', 'Three Knights Opening'];

/** The opening card for a line of positions, or undefined if none of them has a name. */
export function cardOfLine(fens: string[], side: 'w' | 'b'): string | undefined {
  const name = lineOpening(fens);
  if (!name) return undefined;
  const card = cardOf(name, side);
  const petrov = "Petrov's Defense";
  if (FROM_PETROV.includes(card) && fens.some((f) => (openingName(f) ?? '').startsWith(petrov))) return petrov;
  return card;
}

/**
 * The opening a line is in, more exactly than its card: "Queen's Gambit Accepted", not "Queen's Gambit".
 * Lines on the Petrov's card are all called that.
 */
export function openingOfLine(fens: string[], side: 'w' | 'b'): string | undefined {
  const name = lineOpening(fens);
  if (!name) return undefined;
  const petrov = "Petrov's Defense";
  return cardOfLine(fens, side) === petrov ? petrov : familyOf(name);
}

/** The most specific name along a line of positions (the last named one), if any. */
export function lineOpening(fens: string[]): string | undefined {
  for (let i = fens.length - 1; i >= 0; i--) {
    const n = openingName(fens[i]);
    if (n) return n;
  }
  return undefined;
}
