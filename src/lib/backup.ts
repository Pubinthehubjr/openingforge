import { Activity, Goals, cleanActivity, cleanGoals } from './activity';
import { Practice, practiceFrom } from './practice';
import { CardState, MoveNode, ROOT_ID, Repertoire, countUserMoves, newId } from './repertoire';
import { PunishRecords, cleanRecords } from './punishRound';
import { RaceBests, cleanBests } from './race';
import { Tournament, cleanTournament } from './tournament';

/**
 * Backup files: one JSON file with every repertoire, its move tree, notes and drill progress.
 *
 * The format has a version number. When the way repertoires are stored changes, bump
 * BACKUP_VERSION and teach parseBackup to upgrade older files, so old backups keep restoring.
 */

export const BACKUP_FORMAT = 'openingforge-backup';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  /** Epoch ms when the backup was made. */
  createdAt: number;
  /** App version that made the backup, for troubleshooting. */
  appVersion: string;
  repertoires: Repertoire[];
  /** Days practised. Backups made before the app counted them have none, so parseBackup works them out. */
  practice?: Practice;
  /** Time spent, and games and puzzles added by hand. Backups from earlier versions have none. */
  activity?: Activity;
  goals?: Goals;
  tournament?: Tournament | null;
  races?: RaceBests;
  /** How punishing each blunder has gone. The blunders themselves are found again. */
  punished?: PunishRecords;
}

/** What a backup holds besides the repertoires. */
export type BackupExtras = Pick<BackupFile, 'practice' | 'activity' | 'goals' | 'tournament' | 'races' | 'punished'>;

export interface BackupSummary {
  repertoires: number;
  moves: number;
  createdAt: number;
}

export class BackupError extends Error {}

export function createBackup(repertoires: Repertoire[], appVersion: string, now = Date.now(), extras: BackupExtras = {}): BackupFile {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: now, appVersion, repertoires, ...extras };
}

export function backupToText(backup: BackupFile): string {
  return JSON.stringify(backup);
}

/** File name like "OpeningForge backup 2026-12-21.json", in local time. */
export function backupFileName(now = Date.now()): string {
  const d = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `OpeningForge backup ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

export function summarize(backup: Pick<BackupFile, 'repertoires' | 'createdAt'>): BackupSummary {
  return {
    repertoires: backup.repertoires.length,
    moves: backup.repertoires.reduce((n, r) => n + Object.keys(r.nodes).length - 1, 0),
    createdAt: backup.createdAt,
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

function checkNode(id: string, n: unknown, nodes: Record<string, unknown>): n is MoveNode {
  if (!isObject(n) || n.id !== id || !isStr(n.san) || !isStr(n.uci) || !isStr(n.fen)) return false;
  if (!Array.isArray(n.children) || !n.children.every((c) => isStr(c) && c in nodes)) return false;
  if (n.comment !== undefined && !isStr(n.comment)) return false;
  if (id === ROOT_ID) return n.parentId === null;
  return isStr(n.parentId) && n.parentId in nodes;
}

function checkCard(c: unknown): c is CardState {
  return (
    isObject(c) &&
    isNum(c.due) &&
    isNum(c.interval) &&
    isNum(c.ease) &&
    isNum(c.reps) &&
    isNum(c.lapses) &&
    (c.rights === undefined || isNum(c.rights)) &&
    (c.was === undefined || isNum(c.was)) &&
    (c.lastReviewed === undefined || isNum(c.lastReviewed))
  );
}

/** Throws a BackupError with a message for the user if `r` is not a complete repertoire. */
function checkRepertoire(r: unknown, index: number): Repertoire {
  const bad = (why: string) => new BackupError(`Repertoire ${index + 1} in the backup is damaged (${why}).`);
  if (!isObject(r)) throw bad('not a repertoire');
  if (!isStr(r.id) || !r.id || !isStr(r.name) || (r.side !== 'w' && r.side !== 'b')) throw bad('missing name or side');
  if (!isNum(r.createdAt) || !isNum(r.updatedAt)) throw bad('missing dates');
  if (!isObject(r.nodes) || !(ROOT_ID in r.nodes)) throw bad('missing moves');
  const nodes = r.nodes;
  for (const [id, n] of Object.entries(nodes)) if (!checkNode(id, n, nodes)) throw bad(`move ${id} is invalid`);
  if (!isObject(r.cards)) throw bad('missing drill progress');
  for (const [id, c] of Object.entries(r.cards)) {
    if (!(id in nodes) || !checkCard(c)) throw bad('drill progress is invalid');
  }
  if (r.trained !== undefined && !(isObject(r.trained) && Object.values(r.trained).every(isNum))) throw bad('training dates are invalid');
  return r as unknown as Repertoire;
}

/** Reads a backup file. Throws a BackupError whose message can be shown to the user. */
export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('This file is not an OpeningForge backup.');
  }
  if (!isObject(data) || data.format !== BACKUP_FORMAT) throw new BackupError('This file is not an OpeningForge backup.');
  if (!isNum(data.version) || data.version > BACKUP_VERSION) {
    throw new BackupError('This backup was made by a newer version of OpeningForge. Update the app, then try again.');
  }
  if (!Array.isArray(data.repertoires)) throw new BackupError('This backup is damaged (no repertoires).');
  const repertoires = data.repertoires.map(checkRepertoire);
  // Not worth refusing a backup over: days that make no sense are left out.
  const days = isObject(data.practice) ? Object.entries(data.practice) : [];
  const practice: Practice = !isObject(data.practice) ? practiceFrom(repertoires) : Object.fromEntries(days.filter((d): d is [string, number] => /^\d{4}-\d\d-\d\d$/.test(d[0]) && isNum(d[1]) && d[1] > 0));
  return {
    format: BACKUP_FORMAT,
    version: data.version,
    createdAt: isNum(data.createdAt) ? data.createdAt : 0,
    appVersion: isStr(data.appVersion) ? data.appVersion : '',
    repertoires,
    practice,
    activity: cleanActivity(data.activity),
    goals: isObject(data.goals) ? cleanGoals(data.goals) : undefined,
    tournament: cleanTournament(data.tournament),
    races: cleanBests(data.races),
    punished: cleanRecords(data.punished),
  };
}

function sameContent(a: Repertoire, b: Repertoire): boolean {
  const { updatedAt: _a, ...restA } = a;
  const { updatedAt: _b, ...restB } = b;
  return JSON.stringify(restA) === JSON.stringify(restB);
}

/**
 * "Add to what's here": keeps every current repertoire and adds the backup's ones.
 * A backed-up repertoire that is already here unchanged is skipped. One that is here but has changed
 * since is added as a separate copy named "… (restored)", so nothing is overwritten.
 */
export function mergeRepertoires(current: Repertoire[], incoming: Repertoire[]): { result: Repertoire[]; added: number; skipped: number } {
  const result = current.slice();
  const ids = new Set(current.map((r) => r.id));
  let added = 0;
  let skipped = 0;
  for (const rep of incoming) {
    const existing = current.find((r) => r.id === rep.id);
    if (existing && sameContent(existing, rep)) {
      skipped++;
      continue;
    }
    if (ids.has(rep.id)) {
      let id = newId('r');
      while (ids.has(id)) id = newId('r');
      result.push({ ...rep, id, name: `${rep.name} (restored)` });
      ids.add(id);
    } else {
      result.push(rep);
      ids.add(rep.id);
    }
    added++;
  }
  return { result, added, skipped };
}

/** Number of the user's own moves in a backup, for the summary shown before restoring. */
export function userMoveCount(backup: BackupFile): number {
  return backup.repertoires.reduce((n, r) => n + countUserMoves(r), 0);
}
