# OpeningForge

An opening trainer for iPhone and Android. Build a repertoire move by move on the board, keep as many
branches as you like, see Stockfish's evaluation of every position, and drill your lines with spaced
repetition until you know them.

Built with Expo (React Native). Stockfish runs on the phone itself, offline.

## Features in this version

- **Repertoires** for White or Black, saved on the device.
- **Board editor**: tap a piece, tap a square. Every move you add becomes part of a tree, so going back
  and playing a different move creates a branch. Make any branch the main line, delete moves, add notes.
- **Stockfish 19** (lite NNUE, single thread) analyses every position you visit: evaluation bar,
  top 3 lines, and an arrow for the best move. Tap a line to add its first move to your repertoire.
- **Drills**: the app plays your opponent's moves and you answer with yours. Each of your moves is a
  flashcard with an SM-2 style schedule: misses come back in 10 minutes, correct answers push the next
  review out to 1 day, 3 days, then further. Lines with due moves are drilled first; when nothing is due
  you can keep practising.
- **PGN import and export**: paste a line to add it, export the whole tree with variations.

## Running it on your phone

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. In this folder: `npm install`, then `npx expo start`.
3. Install **Expo Go** from the App Store or Google Play and scan the QR code shown in the terminal.

## Development

```bash
npm run typecheck   # TypeScript
npm test            # unit tests for the repertoire tree, PGN and spaced repetition
```

Code layout:

- `src/app/` screens (Expo Router): home, repertoire editor, drill.
- `src/lib/repertoire.ts` move tree, PGN import and export.
- `src/lib/srs.ts` spaced repetition and drill line selection.
- `src/lib/store.tsx` saving to the device (AsyncStorage).
- `src/engine/` Stockfish in a hidden WebView. The WASM binary ships as an asset
  (`assets/engine/stockfish.wasm`) and is handed to a Web Worker in memory, so no network is needed.
- `src/components/` board, engine panel, move list.

## Publishing

Use EAS Build and Submit (`npx eas-cli@latest build`, then `submit`). An Apple Developer account
($99 a year) and a Google Play developer account ($25 once) are needed.

## Licence

GPL-3.0-or-later. The app bundles Stockfish.js (GPLv3) and the cburnett piece set (GPLv2+), so the
source code of any published version must be made available under the GPL. See
[OPEN_SOURCE.md](OPEN_SOURCE.md) for the rules this project follows and the release checklist;
`npm run licenses:check` enforces them on every push.

Credits: [Stockfish](https://stockfishchess.org), [Stockfish.js](https://github.com/nmrugg/stockfish.js)
by Nathan Rugg, [chess.js](https://github.com/jhlywa/chess.js), piece artwork by Colin M.L. Burnett.
