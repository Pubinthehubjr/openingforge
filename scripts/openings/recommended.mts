/// <reference types="node" />
/**
 * Works out the recommended openings, src/data/recommended.json, from the opening book. Stockfish checks
 * every move given to the user, as Autocomplete does in the app.
 *
 *   npx tsx scripts/openings/recommended.mts <book.ofb> <stockfish.js> <output.json> [id...]
 *
 * <stockfish.js> is bin/stockfish-19-lite-single.js of the npm package stockfish@19.0.1, the app's engine.
 */
import { spawn } from 'node:child_process';
import { closeSync, fstatSync, openSync, readSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { AppBook } from '../../src/book/appBook';
import { mainLines, savedAnswers } from '../../src/book/autocomplete';
import { emptySide, lineGroupName, leavesOf } from '../../src/lib/groups';
import { EMPTY_LINE, playOnLine, saveLine } from '../../src/lib/line';
import { Evaluate, checkMove, levelOf, lossOf, movesToCheck } from '../../src/lib/mistakes';
import { Repertoire, Side } from '../../src/lib/repertoire';

/** The largest size: replies met in 1 in 200 of the opening's games. */
const MIN_SHARE = 1 / 200;
const TO_MOVE = 10;

interface Source {
  id: string;
  name: string;
  side: Side;
  /** The moves that make it this opening. Shares are of the games that get here. */
  start: string;
  /** Moves of the user's that belong to the opening, whatever is most popular. */
  keep?: string[];
}

const OPENINGS: Source[] = [
  { id: 'italian', name: 'Italian Game', side: 'w', start: 'e4 e5 Nf3 Nc6 Bc4' },
  { id: 'ruy-lopez', name: 'Ruy Lopez', side: 'w', start: 'e4 e5 Nf3 Nc6 Bb5' },
  { id: 'scotch', name: 'Scotch Game', side: 'w', start: 'e4 e5 Nf3 Nc6 d4' },
  { id: 'danish', name: 'Danish Gambit', side: 'w', start: 'e4 e5 d4 exd4 c3' },
  { id: 'vienna', name: 'Vienna Game', side: 'w', start: 'e4 e5 Nc3' },
  {
    id: 'london',
    name: 'London System',
    side: 'w',
    start: 'd4',
    keep: ['d5', 'Nf6', 'e6', 'c6', 'd6', 'g6', 'f5', 'Nc6'].map((r) => `d4 ${r} Bf4`),
  },
  { id: 'queens-gambit', name: "Queen's Gambit", side: 'w', start: 'd4 d5 c4' },
  { id: 'caro-kann', name: 'Caro-Kann Defense', side: 'b', start: 'e4 c6' },
  { id: 'sicilian', name: 'Sicilian Defense', side: 'b', start: 'e4 c5' },
  { id: 'french', name: 'French Defense', side: 'b', start: 'e4 e6' },
  { id: 'scandinavian', name: 'Scandinavian Defense', side: 'b', start: 'e4 d5' },
  { id: 'qgd', name: "Queen's Gambit Declined", side: 'b', start: 'd4 d5 c4 e6' },
  { id: 'slav', name: 'Slav Defense', side: 'b', start: 'd4 d5 c4 c6' },
  {
    id: 'kings-indian',
    name: "King's Indian Defense",
    side: 'b',
    start: 'd4 Nf6 c4 g6',
    keep: ['d4 Nf6 c4 g6 Nc3 Bg7', 'd4 Nf6 c4 g6 Nf3 Bg7'],
  },
];

const [bookPath, enginePath, output, ...only] = process.argv.slice(2);
const fd = openSync(bookPath, 'r');
const book = new AppBook({
  size: fstatSync(fd).size,
  read: (offset, length) => {
    const bytes = new Uint8Array(length);
    return bytes.subarray(0, readSync(fd, bytes, 0, length, offset));
  },
});

const engine = spawn(process.execPath, [enginePath]);
let onLine = (_line: string) => {};
let buffer = '';
engine.stdout.on('data', (d) => {
  buffer += d;
  for (let i; (i = buffer.indexOf('\n')) >= 0; buffer = buffer.slice(i + 1)) onLine(buffer.slice(0, i));
});
const evaluate: Evaluate = (fen, { depth, only: move }) =>
  new Promise((resolve) => {
    const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
    let score: { cp?: number; mate?: number } = {};
    onLine = (line) => {
      const s = line.match(/score (cp|mate) (-?\d+)/);
      if (s) score = { [s[1]]: sign * Number(s[2]) };
      if (line.startsWith('bestmove')) resolve({ ...score, best: line.split(' ')[1], line: [] });
    };
    engine.stdin.write(`position fen ${fen}\ngo depth ${depth} movetime 5000${move ? ` searchmoves ${move}` : ''}\n`);
  });

function playAll(rep: Repertoire, sans: string) {
  const chess = new Chess();
  return sans.split(' ').reduce((line, san) => playOnLine(rep, line, chess.move(san))!, EMPTY_LINE);
}

const out = [];
for (const o of OPENINGS.filter((x) => !only.length || only.includes(x.id))) {
  let rep = emptySide(o.side, 0);
  for (const sans of [o.start, ...(o.keep ?? [])]) rep = saveLine(rep, playAll(rep, sans), 0).rep;
  // The moves chosen by hand are not checked below, so report what Stockfish makes of them.
  for (const m of movesToCheck([rep])) {
    const check = (await checkMove(evaluate, m.fen, m.uci, m.side))!;
    if (levelOf(check)) console.log(`  ${o.name}: ${m.uci} in ${m.fen} is ${levelOf(check)}, costing ${lossOf(check).toFixed(1)}`);
  }
  const start = playAll(rep, o.start).entries;
  const lines = (await mainLines(
    { rep, start, lookup: (fen) => book.movesFromFen(fen), evaluate },
    TO_MOVE,
    MIN_SHARE,
    savedAnswers(rep),
  ))!;
  lines.sort((a, b) => b.rarest - a.rarest);
  out.push({
    id: o.id,
    name: o.name,
    side: o.side,
    start: start.map((e) => e.uci).join(' '),
    // The opening's own moves: added even if the user has another move saved there.
    core: (o.keep ?? []).map((sans) => playAll(rep, sans).entries.map((e) => e.uci).join(' ')),
    // Each line after the start, with the share of its rarest reply.
    lines: lines.map((l) => [Number(l.rarest.toFixed(4)), l.entries.slice(start.length).map((e) => e.uci).join(' ')]),
  });
  let all = emptySide(o.side, 0);
  for (const l of lines) all = saveLine(all, { entries: l.entries, cursor: 0 }, 0).rep;
  const cards: Record<string, number> = {};
  for (const leaf of leavesOf(all)) cards[lineGroupName(all, leaf)] = (cards[lineGroupName(all, leaf)] ?? 0) + 1;
  const count = (min: number) => lines.filter((l) => l.rarest >= min).length;
  console.log(`${o.name}: ${count(0.02)} / ${count(0.01)} / ${lines.length} lines; cards ${JSON.stringify(cards)}`);
}
writeFileSync(output, JSON.stringify(out) + '\n');
engine.kill();
closeSync(fd);
