// Builds src/data/openings.json, the opening names the app shows, from the Lichess opening list
// (https://github.com/lichess-org/chess-openings, public domain, CC0) copied into data/openings.
// Names are keyed by position (the first four FEN fields, as chess.js writes them), so a line gets its
// name however its moves were ordered.
//
//   node scripts/openings/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const names = {};
let rows = 0, clashes = 0;
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const lines = readFileSync(join(root, 'data/openings', `${f}.tsv`), 'utf8').trim().split('\n').slice(1);
  for (const line of lines) {
    const [, name, pgn] = line.split('\t');
    const chess = new Chess();
    for (const tok of pgn.split(/\s+/)) if (!/^\d+\.$/.test(tok)) chess.move(tok);
    const key = chess.fen().split(' ').slice(0, 4).join(' ');
    rows++;
    // A few positions are listed under two names; keep the first, as Lichess does.
    if (names[key]) clashes++;
    else names[key] = name;
  }
}
const sorted = Object.fromEntries(Object.entries(names).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(join(root, 'src/data/openings.json'), JSON.stringify(sorted) + '\n');
console.log(`${rows} openings, ${Object.keys(sorted).length} positions, ${clashes} positions with a second name skipped`);
