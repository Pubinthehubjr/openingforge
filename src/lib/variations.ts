import type { Group } from './groups';
import { lineOpening } from './openings';
import { Repertoire, moveLabel, pathTo } from './repertoire';

/** An opening's lines sorted by the variation they belong to, for drilling just one of them. */

export interface VariationLine {
  /** The id of its last move. */
  leaf: string;
  /** The rest of its name, if it has one more exact than the variation's: "Short Variation". */
  name: string | null;
  /** What sets it apart: its moves from where the variation's lines part, such as "7. O-O d6 8. h3". */
  moves: string;
}

export interface Variation {
  /** Its name without the opening's, or null for lines with no name of their own. */
  name: string | null;
  lines: VariationLine[];
}

/** "Caro-Kann Defense: Advance Variation, Short Variation" as its variation, "Advance Variation", and the rest. */
function split(full: string | undefined, opening: string, byFamily: boolean): [string | null, string | null] {
  if (!full || full === opening) return [null, null];
  const short = full.startsWith(`${opening}: `) ? full.slice(opening.length + 2) : full;
  const colon = short.indexOf(': ');
  if (byFamily && colon !== -1) return [short.slice(0, colon), short.slice(colon + 2)];
  const comma = short.indexOf(', ');
  return comma === -1 ? [short, null] : [short.slice(0, comma), short.slice(comma + 2)];
}

/** With more variations than this, openings that share a card, such as the Slav and the Queen's Gambit Declined, are one each. */
const MANY = 14;

/** The variations of an opening, those with the most lines first and the unnamed ones last. */
export function variationsOf(rep: Repertoire, group: Group): Variation[] {
  const exact = sorted(rep, group, false);
  return exact.length > MANY ? sorted(rep, group, true) : exact;
}

function sorted(rep: Repertoire, group: Group, byFamily: boolean): Variation[] {
  const found = new Map<string | null, { path: string[]; rest: string | null }[]>();
  for (const leaf of group.leaves) {
    const path = pathTo(rep, leaf);
    const [name, rest] = split(lineOpening(path.map((n) => n.fen)), group.name, byFamily);
    found.set(name, [...(found.get(name) ?? []), { path: path.map((n) => n.id), rest }]);
  }
  return [...found]
    .map(([name, lines]) => {
      let shared = 0;
      while (lines.length > 1 && lines.every(({ path }) => path[shared] && path[shared] === lines[0].path[shared])) shared++;
      return {
        name,
        lines: lines.map(({ path, rest }) => ({
          leaf: path[path.length - 1],
          name: rest,
          moves: path.slice(shared).map((id, i) => moveLabel(shared + i + 1, rep.nodes[id].san, i === 0)).join(' '),
        })),
      };
    })
    .sort((a, b) => Number(a.name === null) - Number(b.name === null) || b.lines.length - a.lines.length || (a.name ?? '').localeCompare(b.name ?? ''));
}
