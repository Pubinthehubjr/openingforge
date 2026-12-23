import { cardOf, cardOfLine, openingName } from './openings';
import { CardState, MoveNode, ROOT_ID, Repertoire, START_FEN, Side, keepTrained, newCard, pathTo } from './repertoire';

/**
 * The user's lines live in one repertoire per side (ids "w" and "b"). The app shows them grouped by
 * opening: each line, from the start to the end of a branch, belongs to the opening of the last named
 * position it reaches. A move shared by several lines (1. e4, say) belongs to each of their openings.
 */

export const SIDE_IDS: Record<Side, string> = { w: 'w', b: 'b' };
export const SIDE_NAMES: Record<Side, string> = { w: 'White', b: 'Black' };
/** The group for lines that reach no named position. */
export const OTHER = 'Other lines';

export function emptySide(side: Side, now = Date.now()): Repertoire {
  return {
    id: SIDE_IDS[side],
    name: SIDE_NAMES[side],
    side,
    nodes: { [ROOT_ID]: { id: ROOT_ID, parentId: null, san: '', uci: '', fen: START_FEN, children: [] } },
    cards: {},
    createdAt: now,
    updatedAt: now,
  };
}

export interface Group {
  side: Side;
  /** The opening card, such as "Caro-Kann Defense" (see cardOf), or OTHER. */
  name: string;
  /** Ends of the lines in this group, in the order the tree lists them. */
  leaves: string[];
  /** Every move on those lines. */
  nodes: Set<string>;
}

/** Ends of all lines, in tree order (main line first). */
export function leavesOf(rep: Repertoire): string[] {
  const out: string[] = [];
  const walk = (id: string) => {
    const n = rep.nodes[id];
    if (!n) return;
    if (n.children.length === 0) {
      if (n.parentId) out.push(id);
      return;
    }
    n.children.forEach(walk);
  };
  walk(ROOT_ID);
  return out;
}

/** The opening a line belongs to. */
export function lineGroupName(rep: Repertoire, leafId: string): string {
  return cardOfLine(pathTo(rep, leafId).map((n) => n.fen), rep.side) ?? OTHER;
}

/** The repertoire's lines grouped by opening, in the order the tree first reaches each opening. */
export function groupsOf(rep: Repertoire): Group[] {
  const groups = new Map<string, Group>();
  for (const leaf of leavesOf(rep)) {
    const name = lineGroupName(rep, leaf);
    let g = groups.get(name);
    if (!g) groups.set(name, (g = { side: rep.side, name, leaves: [], nodes: new Set() }));
    g.leaves.push(leaf);
    for (const n of pathTo(rep, leaf)) g.nodes.add(n.id);
  }
  // "Other lines" last.
  return [...groups.values()].sort((a, b) => Number(a.name === OTHER) - Number(b.name === OTHER));
}

/**
 * The part of the repertoire in one group, as a repertoire of its own: only that opening's moves and
 * their cards. Used for showing a group's progress and choosing its drill lines; changes are made to
 * the whole repertoire.
 */
export function groupView(rep: Repertoire, group: Group): Repertoire {
  const keep = (id: string) => id === ROOT_ID || group.nodes.has(id);
  const nodes: Record<string, MoveNode> = {};
  for (const id of Object.keys(rep.nodes)) {
    if (!keep(id)) continue;
    const n = rep.nodes[id];
    nodes[id] = { ...n, children: n.children.filter(keep) };
  }
  const cards: Record<string, CardState> = {};
  for (const [id, c] of Object.entries(rep.cards)) if (group.nodes.has(id)) cards[id] = c;
  return { ...rep, name: group.name, nodes, cards };
}

export function findGroup(rep: Repertoire, name: string): Group | undefined {
  return groupsOf(rep).find((g) => g.name === name);
}

/** Removes a group's lines. Moves that other openings' lines also use are kept. */
export function deleteGroup(rep: Repertoire, name: string, now = Date.now()): Repertoire {
  const groups = groupsOf(rep);
  const target = groups.find((g) => g.name === name);
  if (!target) return rep;
  const shared = new Set<string>();
  for (const g of groups) if (g !== target) g.nodes.forEach((id) => shared.add(id));
  const gone = new Set([...target.nodes].filter((id) => !shared.has(id)));
  const nodes: Record<string, MoveNode> = {};
  for (const [id, n] of Object.entries(rep.nodes)) {
    if (!gone.has(id)) nodes[id] = gone.size ? { ...n, children: n.children.filter((c) => !gone.has(c)) } : n;
  }
  const cards = Object.fromEntries(Object.entries(rep.cards).filter(([id]) => !gone.has(id)));
  return { ...rep, nodes, cards, ...keepTrained(rep, nodes), updatedAt: now };
}

/**
 * Puts repertoires stored before lines were grouped automatically (one per opening, with names the user
 * typed) into one repertoire per side. Each repertoire's moves are merged into its side's tree; where
 * two had the same move, the card with more practice is kept and different notes are both kept.
 * Already merged lists come back unchanged.
 */
export function mergeBySide(list: Repertoire[], now = Date.now()): Repertoire[] {
  const merged = list.length <= 2 && list.every((r) => r.id === SIDE_IDS[r.side]) && new Set(list.map((r) => r.side)).size === list.length;
  if (merged) return list;
  const out: Partial<Record<Side, Repertoire>> = {};
  const sorted = [...list].sort((a, b) => a.createdAt - b.createdAt);
  for (const src of sorted) {
    const into = out[src.side] ?? { ...emptySide(src.side, now), createdAt: src.createdAt };
    out[src.side] = mergeTree(into, src, now);
  }
  return (['w', 'b'] as const).flatMap((s) => (out[s] ? [out[s]!] : []));
}

function mergeTree(into: Repertoire, src: Repertoire, now: number): Repertoire {
  const nodes = { ...into.nodes };
  const cards = { ...into.cards };
  const trained = { ...into.trained };
  let n = 0;
  const walk = (srcId: string, intoId: string) => {
    for (const childId of src.nodes[srcId]?.children ?? []) {
      const child = src.nodes[childId];
      if (!child) continue;
      const parent = nodes[intoId];
      let targetId = parent.children.find((c) => nodes[c].uci === child.uci);
      if (!targetId) {
        targetId = `${into.side}m${now.toString(36)}${(n++).toString(36)}`;
        while (nodes[targetId]) targetId += 'x';
        nodes[targetId] = { ...child, id: targetId, parentId: intoId, children: [] };
        nodes[intoId] = { ...parent, children: [...parent.children, targetId] };
      } else if (child.comment && child.comment !== nodes[targetId].comment) {
        const old = nodes[targetId].comment;
        nodes[targetId] = { ...nodes[targetId], comment: old ? `${old}\n\n${child.comment}` : child.comment };
      }
      const card = src.cards[childId];
      if (card) {
        const have = cards[targetId];
        cards[targetId] = have && have.reps >= card.reps ? have : card;
      } else if (!cards[targetId] && turnIsUser(src, srcId)) {
        cards[targetId] = newCard(now);
      }
      const drilled = src.trained?.[childId];
      if (drilled) trained[targetId] = Math.max(drilled, trained[targetId] ?? 0);
      walk(childId, targetId);
    }
  };
  walk(ROOT_ID, ROOT_ID);
  const dates = Object.keys(trained).length ? { trained } : {};
  return { ...into, nodes, cards, ...dates, updatedAt: Math.max(into.updatedAt, src.updatedAt) };
}

const turnIsUser = (rep: Repertoire, parentId: string) => rep.nodes[parentId].fen.split(' ')[1] === rep.side;

/**
 * Route id of a side or one of its groups: "w" is all White lines, "w:Italian Game" its Italian Game
 * lines. Screens get it URL-encoded.
 */
export function groupKey(side: Side, name?: string): string {
  return name ? `${SIDE_IDS[side]}:${name}` : SIDE_IDS[side];
}

export function parseKey(key: string): { side: Side; name?: string } | null {
  const i = key.indexOf(':');
  const sideId = i === -1 ? key : key.slice(0, i);
  const side = sideId === SIDE_IDS.w ? 'w' : sideId === SIDE_IDS.b ? 'b' : null;
  if (!side) return null;
  return i === -1 ? { side } : { side, name: key.slice(i + 1) };
}

/** Openings the user has lines for as both White and Black. */
export function playedAsBoth(reps: Repertoire[]): Set<string> {
  const names = (side: Side) => {
    const rep = reps.find((r) => r.id === SIDE_IDS[side]);
    return new Set(rep ? leavesOf(rep).map((leaf) => lineGroupName(rep, leaf)) : []);
  };
  const black = names('b');
  return new Set([...names('w')].filter((n) => black.has(n)));
}

/** An opening's title: its name, with the colour if the user plays it as both, as in "Petrov's Defense (White)". */
export function openingTitle(name: string, side: Side, both: Set<string>): string {
  return both.has(name) ? `${name} (${SIDE_NAMES[side]})` : name;
}

export interface OpeningGroup {
  key: string;
  /** The name to show (see openingTitle). */
  title: string;
  group: Group;
  /** The group as a repertoire of its own (see groupView), with `id` set to `key`. */
  view: Repertoire;
}

/** Every opening group, White's first. */
export function openingGroups(reps: Repertoire[]): OpeningGroup[] {
  const both = playedAsBoth(reps);
  return (['w', 'b'] as const).flatMap((side) => {
    const rep = reps.find((r) => r.id === SIDE_IDS[side]);
    if (!rep) return [];
    return groupsOf(rep).map((group) => {
      const key = groupKey(side, group.name);
      return { key, title: openingTitle(group.name, side, both), group, view: { ...groupView(rep, group), id: key } };
    });
  });
}

/**
 * The picture for an opening's card: the earliest position on its lines that has the opening's name,
 * such as 1. d4 d5 2. c4 for the Queen's Gambit. Undefined if no position has it, as for OTHER.
 */
export function openingFen(rep: Repertoire, group: Group): string | undefined {
  let level = [ROOT_ID];
  while (level.length) {
    for (const id of level) {
      const { fen } = rep.nodes[id];
      const name = openingName(fen);
      if (name && cardOf(name, group.side) === group.name) return fen;
    }
    level = level.flatMap((id) => rep.nodes[id].children.filter((c) => group.nodes.has(c)));
  }
  return undefined;
}

/** Where a group's lines part ways: the last move all of them share (the root if they share none). */
export function groupStart(rep: Repertoire, group: Group): string {
  let id = ROOT_ID;
  for (;;) {
    const next = rep.nodes[id]?.children.filter((c) => group.nodes.has(c)) ?? [];
    if (next.length !== 1 || group.leaves.includes(id)) return id;
    id = next[0];
  }
}

/** A group's view plus the moves of the line being edited, so new moves show before they are filed. */
export function groupViewWith(rep: Repertoire, group: Group, extra: Iterable<string>): Repertoire {
  const nodes = new Set(group.nodes);
  for (const id of extra) nodes.add(id);
  return groupView(rep, { ...group, nodes });
}
