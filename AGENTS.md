This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Open source licence rules (always)

The app ships Stockfish (GPLv3), so the whole app is GPL-3.0-or-later and will be sold on the App Store
and Google Play. The owner relies on you to keep it compliant. Read `OPEN_SOURCE.md` for the rules.

- Run `npm run licenses:check` before declaring any task done, with typecheck and tests.
- After adding, removing or updating a dependency, run `npm run licenses:generate` and commit
  `src/legal/notices.json` with the change.
- Never add code, assets or libraries whose licence is not GPL-3.0 compatible (no proprietary SDKs,
  "non-commercial" licences or GPL-2.0-only code) without asking the owner first and explaining why.
- Anything copied into the repo (not installed from npm) goes into `src/legal/components.json`.
- Keep the About and licences screen (`src/app/licenses.tsx`) linked from Settings, and Settings
  linked from Home (the gear, there before the book is downloaded too). Paywalls must
  never hide it.
- Never commit secrets: the repository will become public.
- Before any build goes to anyone else (TestFlight, Play testing, store release), walk the owner
  through the release checklist in `OPEN_SOURCE.md`.
- At the start of a session, check the review log at the end of `OPEN_SOURCE.md`. If the last review is
  more than 3 months old, tell the owner and offer to do the review.
