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

/** The most specific name along a line of positions (the last named one), if any. */
export function lineOpening(fens: string[]): string | undefined {
  for (let i = fens.length - 1; i >= 0; i--) {
    const n = openingName(fens[i]);
    if (n) return n;
  }
  return undefined;
}
