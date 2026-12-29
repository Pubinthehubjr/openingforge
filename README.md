# OpeningForge

**A chess opening trainer for iPhone and Android.** Build your repertoire move by move, keep every
branch you need, check each position with Stockfish, and drill your lines with spaced repetition until
they stick.

<p align="center">
  <img src="docs/screenshots/train.png" width="200" alt="Moves due today, progress and repertoires to review" />
  <img src="docs/screenshots/repertoires.png" width="200" alt="Repertoires tab with board previews and progress" />
  <img src="docs/screenshots/editor.png" width="200" alt="Repertoire editor with Stockfish analysis and the move tree" />
  <img src="docs/screenshots/drill.png" width="200" alt="Drill: play your move from memory" />
</p>

> **Status:** in development, not yet on the App Store or Google Play.

## Features

- **Home**: how many lines are due today, roughly how long they will take, your next gap, and what your
  recent games missed. One tap starts the review.
- **Drill**: every opening you know, the longest untrained first.
- **Repertoires** for White or Black, each with a board preview of its main line and its progress.
- **Board editor**: tap a piece, then a square. Every move becomes part of a tree, so going back and
  playing something else creates a branch. Promote any branch to the main line, delete moves, add notes.
- **Autocomplete**: carries a line on from any position with the opponent's main replies. Your moves are
  the ones strong players choose most, checked by Stockfish.
- **Recommended openings**: add a whole opening in one go, in three sizes. They come with the app and are
  worked out from the opening book by `scripts/openings/recommended.mts`.
- **Stockfish 19** (lite NNUE) runs on the phone, offline: evaluation and the top 3 lines.
  Tap a line to add its move to your repertoire.
- **How drills work**: every line of the opening, one after another in a random order. The app plays your
  opponent's moves and you answer with yours, with a hint if you need one. At the end, go again with all
  the lines or only the ones that went wrong. Each of your moves is also a flashcard on an SM-2 style
  schedule, which decides the lines that are due: Home drills just those.
- **Your real games**: enter a Lichess username to see where your recent games left your lines, and
  drill the moves you missed. No login needed.
- **Mistake check**: Stockfish looks through your own moves on the phone and points out the ones that
  give away too much, with a better move for each.
- **Play**: play a game from memory against real opening moves, then Stockfish. Afterwards, review where
  you left your lines and what your mistakes were.
- **Streak**: days in a row with a line drilled, and this week's lines against last week's.
- **Board colours and sounds**, both our own. The sounds are made by `scripts/sounds/build.mjs`.
- **Coverage**: each opening says in how many games you would have your first five moves ready, going by
  how often people play each reply.
- **Trouble spots**: a short drill of the moves you keep missing, until you have each right three times in a
  row.
- **Gaps**: common replies you have no answer to, each with a suggested move to add in one tap.
- **PGN import and export**, with variations.
- **Backup and restore** to a file you keep in Files, iCloud Drive, Google Drive or email.

## Privacy

There is no account and no server. Your repertoires and progress are stored on your phone only, and the
app collects no analytics. Nothing leaves the device unless you export a PGN or back up to a file,
send feedback, or enter a Lichess username so the app can download your public games. Then the username is sent to
Lichess; your lines are not. The opening book downloads from GitHub, which sees your internet address like any
website.

## Planned

- A tournament calendar with a countdown on the Home screen.
- Chess.com games, only with Chess.com's written permission.

OpeningForge is an independent project. It is **not affiliated with, endorsed by or sponsored by
Chess.com or Lichess**.

## Running it

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. In this folder: `npm install`, then `npx expo start`.
3. Install **Expo Go** from the App Store or Google Play and scan the QR code shown in the terminal.

## Development

```bash
npx tsc --noEmit          # type check
npm test                  # unit tests: repertoire tree, PGN, spaced repetition, backup, stats
npm run licenses:check    # open-source licence rules (see OPEN_SOURCE.md)
```

The same checks run on GitHub for every push.

| Folder | What is in it |
| --- | --- |
| `src/app/` | Screens (Expo Router). `(tabs)/` holds Home, Drill (`train.tsx`), Repertoires, Play (`spar.tsx`) and Progress; Settings, the editor, drill, backup and licences screens open on top. |
| `src/components/` | The board, engine panel, move list, and shared UI parts in `ui.tsx`. |
| `src/theme.ts` | Design tokens: colours, spacing, corner radii and text styles. |
| `src/lib/` | The move tree and PGN (`repertoire.ts`), spaced repetition (`srs.ts`), training stats (`stats.ts`), backups (`backup.ts`), and saving to the device (`store.tsx`). |
| `src/engine/` | Stockfish in a hidden WebView. The WASM binary ships as an asset (`assets/engine/stockfish.wasm`), so no network is needed. |
| `src/legal/` | Licence notices shown in the app, and the list of third-party files copied into the repository. |

Publishing uses EAS Build and Submit (`npx eas-cli@latest build`, then `submit`).

## Licence

OpeningForge is free software: GPL-3.0-or-later. It bundles Stockfish.js (GPLv3) and the cburnett
piece set (GPLv2 or later). The source code of every published version is available here. See
[OPEN_SOURCE.md](OPEN_SOURCE.md) for the rules this project follows and its release checklist.

Credits: [Stockfish](https://stockfishchess.org) and its contributors,
[Stockfish.js](https://github.com/nmrugg/stockfish.js) by Nathan Rugg and Chess.com,
[chess.js](https://github.com/jhlywa/chess.js), and piece artwork by Colin M.L. Burnett.
