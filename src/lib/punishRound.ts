import type { Punishment, Suspect } from '../book/blunders';

/** Which blunders to practise: a round of new ones first, then those that went wrong, then the oldest. */

export const ROUND = 10;

export type Puzzle = Suspect & Punishment;

/** How a blunder went when it was last practised. */
export interface PunishRecord {
  /** Times punished in a row without a wrong move or help. */
  right: number;
  /** Epoch ms. */
  at: number;
}

export type PunishRecords = Record<string, PunishRecord>;

/** Adds to a round, without repeats, until it is full. */
export function extend(round: Puzzle[], more: Puzzle[]): Puzzle[] {
  const has = new Set(round.map((p) => p.key));
  return [...round, ...more.filter((p) => !has.has(p.key))].slice(0, ROUND);
}

/** Blunders not practised yet, the most often played first. */
export function fresh(known: Puzzle[], records: PunishRecords): Puzzle[] {
  return known.filter((p) => !records[p.key]).sort((a, b) => b.games - a.games);
}

/** Blunders practised before: those last missed first, then the longest ago. */
export function again(known: Puzzle[], records: PunishRecords): Puzzle[] {
  return known
    .filter((p) => records[p.key])
    .sort((a, b) => {
      const [x, y] = [records[a.key], records[b.key]];
      return Number(x.right > 0) - Number(y.right > 0) || x.at - y.at;
    });
}

/** Puts two records together, keeping the later practice of each blunder. */
export function mergeRecords(a: PunishRecords, b: PunishRecords): PunishRecords {
  const out = { ...a };
  for (const [k, r] of Object.entries(b)) if (!out[k] || out[k].at < r.at) out[k] = r;
  return out;
}

/** Reads records from a backup, leaving out anything that makes no sense. */
export function cleanRecords(data: unknown): PunishRecords {
  if (typeof data !== 'object' || data === null) return {};
  const ok = (r: unknown): r is PunishRecord => typeof r === 'object' && r !== null && Number.isInteger((r as PunishRecord).right) && Number.isFinite((r as PunishRecord).at);
  return Object.fromEntries(Object.entries(data).filter((e): e is [string, PunishRecord] => ok(e[1])).map(([k, { right, at }]) => [k, { right, at }]));
}

export function record(records: PunishRecords, key: string, right: boolean, now = Date.now()): PunishRecords {
  return { ...records, [key]: { right: right ? (records[key]?.right ?? 0) + 1 : 0, at: now } };
}
