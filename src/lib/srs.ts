import { CardState, MoveNode, Repertoire, ROOT_ID, isUserMove, newCard } from './repertoire';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Simplified SM-2. A miss sends the card back to learning and brings it back in 10 minutes. */
export function review(card: CardState, correct: boolean, now = Date.now()): CardState {
  if (!correct) {
    return {
      ...card,
      reps: 0,
      interval: 0,
      lapses: card.lapses + 1,
      ease: Math.max(1.3, card.ease - 0.2),
      due: now + 10 * MINUTE,
      lastReviewed: now,
    };
  }
  let interval: number;
  if (card.reps === 0) interval = 1;
  else if (card.reps === 1) interval = 3;
  else interval = Math.round(Math.max(card.interval, 1) * card.ease);
  return {
    ...card,
    reps: card.reps + 1,
    interval,
    ease: Math.min(3.0, card.ease + 0.05),
    due: now + interval * DAY,
    lastReviewed: now,
  };
}

export function isDue(card: CardState | undefined, now = Date.now()): boolean {
  return !card || card.due <= now;
}

export function dueCount(rep: Repertoire, now = Date.now()): number {
  return Object.values(rep.cards).filter((c) => c.due <= now).length;
}

/** Due user moves under a node, counting the node itself. */
function dueInSubtree(rep: Repertoire, nodeId: string, now: number, memo: Map<string, number>): number {
  const hit = memo.get(nodeId);
  if (hit !== undefined) return hit;
  const node = rep.nodes[nodeId];
  let total = 0;
  if (node.parentId && isUserMove(rep, nodeId) && isDue(rep.cards[nodeId], now)) total++;
  for (const c of node.children) total += dueInSubtree(rep, c, now, memo);
  memo.set(nodeId, total);
  return total;
}

/**
 * Chooses a line to drill, from the start to a leaf. At each branch it prefers the move
 * with the most due moves after it, picking at random among ties, so due moves come up first.
 * Returns the node ids of the chosen line, or an empty list if there is nothing to drill.
 */
export function pickDrillLine(
  rep: Repertoire,
  now = Date.now(),
  rand: () => number = Math.random,
  onlyDue = false,
): string[] {
  if (onlyDue && dueInSubtree(rep, ROOT_ID, now, new Map()) === 0) return [];
  return extendLine(rep, ROOT_ID, now, rand);
}

/** Continues a drill line from `fromId` (exclusive) to a leaf, using the same rule as pickDrillLine. */
export function extendLine(
  rep: Repertoire,
  fromId: string,
  now = Date.now(),
  rand: () => number = Math.random,
): string[] {
  const memo = new Map<string, number>();
  const line: string[] = [];
  let cur: MoveNode = rep.nodes[fromId];
  while (cur && cur.children.length > 0) {
    const scored = cur.children.map((id) => ({ id, due: dueInSubtree(rep, id, now, memo) }));
    const best = Math.max(...scored.map((s) => s.due));
    const pool = best > 0 ? scored.filter((s) => s.due === best) : scored;
    const pick = pool[Math.floor(rand() * pool.length) % pool.length];
    line.push(pick.id);
    cur = rep.nodes[pick.id];
  }
  return line;
}

/** Records the result of a drill move. Correct answers only advance cards that were due. */
export function recordDrillAnswer(rep: Repertoire, nodeId: string, correct: boolean, now = Date.now()): Repertoire {
  const card = rep.cards[nodeId] ?? newCard(now);
  if (correct && !isDue(card, now)) return rep;
  return { ...rep, cards: { ...rep.cards, [nodeId]: review(card, correct, now) } };
}

export function nextDueLabel(rep: Repertoire, now = Date.now()): string {
  const cards = Object.values(rep.cards);
  if (cards.length === 0) return 'No moves yet';
  const due = cards.filter((c) => c.due <= now).length;
  if (due > 0) return `${due} due now`;
  const next = Math.min(...cards.map((c) => c.due));
  const mins = Math.round((next - now) / MINUTE);
  if (mins < 60) return `Next review in ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 36) return `Next review in ${hours} h`;
  return `Next review in ${Math.round(hours / 24)} days`;
}
