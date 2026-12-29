# Open source: the rules OpeningForge follows

OpeningForge ships the Stockfish chess engine, which is licensed under the **GNU GPL version 3**. That
makes the whole app GPL-3.0-or-later. Selling the app or charging for features is allowed. In return,
the source code has to be open, and the app has to say so.

This file lists the rules, what checks them automatically, and what a person has to do by hand.
It is the usual reading of the GPL, not legal advice. Talk to a lawyer who knows open-source licences
if the app starts earning real money or anyone complains.

## The rules

1. **The whole app is GPL-3.0-or-later.** `package.json` says so, and `LICENSE` has the full licence text.
2. **Anyone who gets the app can get its source code.** The source must match the version they have,
   including the paywalled parts. In practice: a public GitHub repository, with a git tag for each
   released version (`v1.0.0`, `v1.1.0` and so on).
3. **The app shows its licence.** The **About and licences** screen (`src/app/licenses.tsx`, linked
   from Settings, the gear on Home) shows:
   - a short notice, always in view: copyright, that people may share the app under the GPL, no warranty
   - where the source code is
   - credits for Stockfish and the chess pieces
   - the licence of every library in the app
   - the full GPL text

   These last four can be collapsed until tapped.
4. **Everything we include must be compatible with the GPL.** MIT, BSD, Apache-2.0, ISC and MPL-2.0 are
   fine. Proprietary code, "non-commercial" licences and GPL-2.0-only code are not. Ask first if unsure.
5. **Code copied into the repo keeps its credits and a pointer to its source.** These are recorded in
   `src/legal/components.json`:
   - Stockfish.js 19.0.1: the npm package `stockfish`, files `stockfish-19-lite-single.js` and `.wasm`, unmodified
   - the cburnett chess pieces (GPL-2.0-or-later)
6. **No extra restrictions on the code.** A paywall in the app is fine. What isn't allowed is a licence
   that forbids people from studying, changing or sharing the code.
7. **Names.** "Powered by Stockfish" is fine. Don't name the app after Stockfish, Lichess or Chess.com,
   or suggest they endorse it.
8. **The repository will be public, so it must never contain secrets.** That means API keys, signing
   keys, `.env` files or store credentials. Once the repo is public, everything in its history is public.

## What is checked automatically

`npm run licenses:check` (in `scripts/licenses.mjs`) runs on every push, in the **Checks** workflow and
before each preview is published. It fails when:

- `package.json` or `LICENSE` stop saying GPL-3.0-or-later.
- `app.json` has no `extra.sourceCodeUrl` pointing at the GitHub repository.
- A dependency (including the dependencies it pulls in) has a licence that isn't on the compatible list.
- The Stockfish files or the piece artwork change without `src/legal/components.json` being updated.
- The licence list shown in the app (`src/legal/notices.json`) no longer matches the installed packages,
  or a package's licence text is missing.
- The About and licences screen is missing or no longer linked from Settings (the gear on Home).

## What to do when…

**Adding, removing or updating a library:**
1. Install it with `npx expo install <name>`.
2. Run `npm run licenses:generate`. It rebuilds the licence list shown in the app from the code that
   actually ships in the app.
3. Run `npm run licenses:check` and commit `src/legal/notices.json` together with the change.

**Updating Stockfish or the piece artwork:**
- Replace the files, then update the entry in `src/legal/components.json`: the version, where the source
  is, and the new `sha256` values (`shasum -a 256 <file>`).
- Keep `assets/engine/STOCKFISH-COPYING.txt`.

**Adding code or artwork found online** (an icon, a sound, a snippet): check its licence first. Record
it in `src/legal/components.json` if it's copied into the repo.

## Before each release (TestFlight, Play testing or the stores)

Giving the app to anyone counts as distributing it. Beta testers count too.

- [ ] `npm run licenses:check` passes, and so do `npx tsc --noEmit` and `npm test`.
- [ ] The GitHub repository is **public**. It must be public before the first build reaches anyone
      outside you. Before making it public, check the history for secrets.
- [ ] The release commit is tagged, e.g. `git tag v1.0.0 && git push origin v1.0.0`, so the matching
      source can always be found.
- [ ] Open **About and licences** in the release build: the source link works, and the version number
      is right.
- [ ] The store description says the app is open source under the GPL, with the GitHub link.
- [ ] App Store only: consider a custom licence agreement in App Store Connect saying the app is
      licensed under the GPL, instead of Apple's standard one. Decide this before the first release (see
      the open question below).
- [ ] If the release imports games from Chess.com: written permission from Chess.com is on file, and
      the import can be switched off. Never use their names, logos, colours, sounds or "Game Review"
      wording, and say the app is not affiliated with Chess.com (the README and Settings do).

## Open question for the owner

**App Store and the GPL.** The Free Software Foundation argues that Apple's App Store terms add
restrictions the GPL doesn't allow. One copyright holder had the GPL video player VLC removed in 2011.
In practice many GPL apps ship there, including the official Lichess app, which bundles Stockfish.
The risk only becomes real if a copyright holder objects. Two common steps reduce it:

- Use a custom licence agreement that points to the GPL.
- Add a short "App Store exception" to *your own* code (allowed by section 7 of the GPL). It can't
  cover Stockfish, which you don't own.

Decide before the first App Store release.

## Review log

Review the rules at least **every 3 months**, and before every release. Check:

- `npm run licenses:check` passes.
- `src/legal/components.json` is still accurate.
- The release checklist above is still right.
- There's no news about the Stockfish licence or App Store policy.

Then add a line here.

| Date | Who | Result |
| --- | --- | --- |
| 2026-12-21 | Claude | First audit. All 588 non-dev packages have GPL-compatible licences, mostly MIT. The bundled engine was matched byte-for-byte to npm `stockfish@19.0.1`. Added the automatic check, the in-app About and licences screen, and this guide. Repo still private: fine until the first build goes to anyone else. |
