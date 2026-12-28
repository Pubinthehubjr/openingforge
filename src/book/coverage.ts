import type { Group } from '../lib/groups';
import { cardOf, openingName } from '../lib/openings';
import { ROOT_ID, Repertoire, pathTo, turnOf } from '../lib/repertoire';
import type { BookMove } from './appBook';

type Lookup = (fen: string) => BookMove[] | null | undefined;

export interface Coverage {
  /** The share of the opening's games in which you have every move ready, up to and including move `to`. */
  share: number;
  to: number;
}

const USUAL_MOVE = 5;
/** An opening that only gets its name late is measured this many moves on from there. */
const FURTHER = 2;

/**
 * How much of an opening its lines prepare you for, counting how often people play each reply. Games count
 * from where the line first has the opening's name. Null if no position has it, as for "Other lines".
 */
export function coverage(rep: Repertoire, group: Group, lookup: Lookup): Coverage | null {
  // Where the opening begins. There can be several ways in, such as 1. d4 d5 2. Bf4 and 1. d4 Nf6 2. Bf4.
  const entries = new Map<string, number>();
  for (const leaf of group.leaves) {
    const path = pathTo(rep, leaf);
    const i = path.findIndex((n) => {
      const name = openingName(n.fen);
      return !!name && cardOf(name, rep.side) === group.name;
    });
    if (i !== -1) entries.set(path[i].id, i + 1);
  }
  if (entries.size === 0) return null;
  const to = Math.max(USUAL_MOVE, Math.ceil(Math.min(...entries.values()) / 2) + FURTHER);

  /** The share of games here that go on with each saved reply, or null if the book does not know. */
  const replies = (id: string): Map<string, number> | null => {
    const node = rep.nodes[id];
    const moves = lookup(node.fen);
    const games = (moves ?? []).reduce((t, m) => t + m.all.games, 0);
    if (!moves || games === 0) return null;
    return new Map(node.children.map((c) => [c, (moves.find((m) => m.uci === rep.nodes[c].uci)?.all.games ?? 0) / games]));
  };

  const ready = (id: string, ply: number): number => {
    const node = rep.nodes[id];
    if (turnOf(node.fen) === rep.side) return node.children[0] ? ready(node.children[0], ply + 1) : 0;
    if (Math.ceil(ply / 2) >= to) return 1;
    const shares = replies(id);
    // Too rare for the book: hardly anyone gets further, so there is nothing left to prepare.
    if (!shares) return 1;
    return [...shares].reduce((sum, [c, share]) => (share > 0 ? sum + share * ready(c, ply + 1) : sum), 0);
  };

  /** How often a game played with these lines gets to a position. */
  const reach = (id: string): number => {
    let p = 1;
    let parent = ROOT_ID;
    for (const n of pathTo(rep, id)) {
      if (turnOf(rep.nodes[parent].fen) !== rep.side) p *= replies(parent)?.get(n.id) ?? 0;
      parent = n.id;
    }
    return p;
  };

  let all = 0;
  let prepared = 0;
  for (const [id, ply] of entries) {
    const weight = reach(id);
    all += weight;
    prepared += weight * ready(id, ply);
  }
  return all > 0 ? { share: prepared / all, to } : null;
}

/** "86%", but never 100% unless it is, and never 0% if there is something. */
export function coverageLabel(c: Coverage): string {
  const pct = Math.round(c.share * 100);
  return `${c.share < 1 ? Math.min(99, c.share > 0 ? Math.max(1, pct) : 0) : 100}%`;
}
