/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_VERSION,
  BackupError,
  backupFileName,
  backupToText,
  createBackup,
  mergeRepertoires,
  parseBackup,
  summarize,
  userMoveCount,
} from '../src/lib/backup';
import { ROOT_ID, Repertoire, addMove, createRepertoire, setComment } from '../src/lib/repertoire';
import { recordDrillAnswer } from '../src/lib/srs';

function play(rep: Repertoire, ...ucis: string[]) {
  let cur = ROOT_ID;
  for (const u of ucis) {
    const res = addMove(rep, cur, { from: u.slice(0, 2), to: u.slice(2, 4) });
    if (!res) throw new Error(`illegal move ${u}`);
    rep = res.rep;
    cur = res.nodeId;
  }
  return { rep, id: cur };
}

function sample(): Repertoire[] {
  let italian = createRepertoire('Italian', 'w', 1000);
  ({ rep: italian } = play(italian, 'e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'));
  const e4 = italian.nodes[ROOT_ID].children[0];
  italian = setComment(italian, e4, 'Best by test', 2000);
  italian = recordDrillAnswer(italian, e4, true, 3000);
  let caro = createRepertoire('Caro-Kann', 'b', 1000);
  ({ rep: caro } = play(caro, 'e2e4', 'c7c6'));
  return [italian, caro];
}

test('a backup round-trips every repertoire, comment and drill progress', () => {
  const reps = sample();
  const text = backupToText(createBackup(reps, '1.0.0', 5000));
  const back = parseBackup(text);
  assert.equal(back.version, BACKUP_VERSION);
  assert.equal(back.appVersion, '1.0.0');
  assert.equal(back.createdAt, 5000);
  assert.deepEqual(back.repertoires, reps);
  assert.deepEqual(summarize(back), { repertoires: 2, moves: 7, createdAt: 5000 });
  assert.equal(userMoveCount(back), 4); // e4, Nf3, Bc4 for White; c6 for Black
});

test('backup file names use the date', () => {
  assert.match(backupFileName(new Date(2026, 11, 21, 15, 30).getTime()), /^OpeningForge backup 2026-12-21\.json$/);
});

test('files that are not backups, or are damaged, are refused with a clear message', () => {
  assert.throws(() => parseBackup('not json'), (e) => e instanceof BackupError && /not an OpeningForge backup/.test(e.message));
  assert.throws(() => parseBackup('{"hello":1}'), /not an OpeningForge backup/);
  assert.throws(() => parseBackup(JSON.stringify({ ...createBackup([], 'x'), version: BACKUP_VERSION + 1 })), /newer version/);

  const good = createBackup(sample(), '1.0.0');
  const broken = JSON.parse(backupToText(good));
  delete broken.repertoires[1].nodes[ROOT_ID];
  assert.throws(() => parseBackup(JSON.stringify(broken)), /Repertoire 2 in the backup is damaged/);

  const dangling = JSON.parse(backupToText(good));
  dangling.repertoires[0].nodes[ROOT_ID].children.push('missing');
  assert.throws(() => parseBackup(JSON.stringify(dangling)), /Repertoire 1 in the backup is damaged/);

  const badCard = JSON.parse(backupToText(good));
  const cardId = Object.keys(badCard.repertoires[0].cards)[0];
  badCard.repertoires[0].cards[cardId].due = 'tomorrow';
  assert.throws(() => parseBackup(JSON.stringify(badCard)), /drill progress is invalid/);
});

test('merging adds new repertoires, skips unchanged ones and copies changed ones', () => {
  const [italian, caro] = sample();
  const london = createRepertoire('London', 'w', 1000);

  // Unchanged copy of Italian is skipped; London is new.
  let m = mergeRepertoires([italian], [italian, london]);
  assert.equal(m.added, 1);
  assert.equal(m.skipped, 1);
  assert.deepEqual(m.result.map((r) => r.name), ['Italian', 'London']);

  // Caro-Kann changed on the phone since the backup: the backup's version is added beside it.
  const changed = play(caro, 'e2e4', 'c7c6', 'd2d4').rep;
  m = mergeRepertoires([changed], [caro]);
  assert.equal(m.added, 1);
  assert.deepEqual(m.result.map((r) => r.name), ['Caro-Kann', 'Caro-Kann (restored)']);
  assert.notEqual(m.result[1].id, changed.id);
  assert.equal(m.result[0], changed); // the current one is untouched
});
