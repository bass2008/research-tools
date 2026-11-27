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

- Every new APK build goes to `/home/sergey/Samba/apk/arcana-sense-dev.apk` right away, replacing the file there; no separate request is needed (owner, 22.11.2026; `README.md`, «Поставить на телефон»).
- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
- The «Знания» tab repeats the site's encyclopedia: the same sections and the same «Статьи», from one source. See «„Знания“ в приложении повторяют энциклопедию сайта» in `../AGENTS.md`.
- Agreed differences from the site are listed in `../docs/decisions.md`, section «Отклонения приложения от сайта» (and for «Сегодня» in `../docs/today-tab.md`). They are not defects; add a new one there only with the owner's approval.

## Colours and schemes

The app has two schemes: light (default, the site palette) and gold. Colours are written in the gold palette and pass through `c()` from `src/theme/scheme.ts`; the light scheme swaps each one via `src/theme/lightMap.ts`.

- Wrap every colour literal in `c('#…')` (also inside `boxShadow` strings); a new gold shade needs its light pair in `lightMap.ts`.
- Module-level `StyleSheet.create` with colours goes inside `themed(() => …)`; colour objects use `tokens({...})`. A colour computed once at import stays in the old scheme after a switch.
- Switching remounts the navigator (`key={scheme}` in `src/app/_layout.tsx`); there is no restart.

## Arcana pictures everywhere

Every item of every contents list carries a fan of arcana cards (owner's rule 22.11.2026, `docs/mobile-requirements.md`
«Картинки арканов — везде»): the section's own cards, otherwise the arcana it discusses, otherwise the reading's or
article's main cards. Introductions and service items (summary, FAQ, sources) included. A list of chapters without cards
is not done.

## Versions and JS updates

`X.Y.Z+N (code)` (`../docs/mobile-requirements.md` «Версии и обновления»). `X.Y.Z` is the native part and the runtime of
JS updates: a change to `app.config.ts`, `plugins/`, a native dependency or the Expo version needs a new
`ARCANA_MOBILE_VERSION` and a store build — an update built against new native code would crash on an old install.
JS-only fixes go out with `scripts/ota-publish.sh` (test channel first), from committed code only: the next store
build comes from git (`--allow-dirty` is for the test channel, and such an update cannot be promoted). The update manifest is signed: never route it
through the site's JSON `forward`, only `web/app/api/_lib/rawUpstream.ts`.

## The «+» of a new reading

Only on the tabs and the cabinet (owner's rule 22.11.2026, `docs/mobile-requirements.md`): `Page` asks for it when `tab`,
`LuxPage` always. Reading screens, articles, forms, settings and web pages have none. It is one button over the whole
tab pager (`(tabs)/_layout.tsx`) and one over the cabinet, not a copy per page: a swipe must not carry it (owner's rule
23.11.2026). A page only says whether it wants it (`NewReadingWish`, by focus); the person can drag it, the place is kept
on the device (`arcana.fab`), by default 72 dp above the tab bar.

## Opening a tab

Go to a tab only through `openTab` (`src/native/tabs.ts`, `router.dismissTo`); `useNavigate` does it for tab links.
A `router.push`, `navigate` or `replace` to `/`, `/matrix`, `/compatibility`, `/encyclopedia` or `/individual` from a
screen above the tabs builds a second copy of all five tabs: drawn anew, its first swipes stall, and it stays in memory.
A plain tab press on a screen right above the tabs (the cabinet) uses `returnToTab`: by address all five tabs re-render.
A frequently opened screen pushed right from the tabs takes `options={overTabs}` in `src/app/_layout.tsx` (Android
transparent modal: the tabs stay attached, the return is ~20 ms instead of 30–60; a screen pushed from it is a card, and
the covered one turns into a card too, or the way back would bring back it and the tabs at once).

## Smoothness and response — measured, never assumed

Read `../docs/mobile-tech.md` «Плавность и отклик» before touching the tabs, the cabinet, charts and dials
(`MatrixMap`, `TodayDial`, `PairDial`, `GoldScheme`), arcana images, navigation or data loading (`useRemote`,
`useReadingProgress`). Budgets and the regression rule are in `../docs/mobile-requirements.md` «Отклик и плавность»
(owner, 22.11.2026): such a change ships only with a before/after table measured on the real phone over Wi-Fi
debugging. The emulator does not count — it was smooth while the phone dropped 93–97 % of swipe frames.

- Android GPU budget (`Max resource usage` in `dumpsys gfxinfo`) = screen pixels × 48 bytes: 216 MB at 1440×3120, but
  100 MB at 720×1560 (a floor, measured). Past it every frame re-uploads textures (80–150 ms frames). Every `<Svg>` is
  an ARGB bitmap of its view size, redrawn in software on the UI thread on any prop change. Keep
  `offscreenPageLimit: 1`, charts drawn at ≤ 720 px, card art no larger than the card on screen (`halfDeck` ≤ 370 px,
  `mediumDeck` ≤ 585 px, full above); check with `scripts/perf.py textures` (janky frames and slow bitmap uploads on warm swipes, GPU
  memory against the phone's `Max resource usage`).
- `resizeMode="repeat"` renders the pattern into a bitmap as large as the whole repeated area, one per view: the star
  pattern of dark cards took its file's size, 1080 dp — a 4050 px, 65 MB texture. A bundled image without an explicit
  size takes its file's size: size image layers yourself (`width/height: '100%'` inside an unpadded box), and look for
  `Texture upload(…) WxH` in a Perfetto trace.
- No re-render without a change. Heavy components do not subscribe to focus: `useReducedMotion`, not `useMotion`
  (which re-renders on every focus change), entrance decided once at mount. Set state only when the value differs;
  a request starts without a state change of its own; a background `recheck` does not mark other screens stale.
  The root layout reads no route params.
- `patches/react-native-svg+15.16.0.patch` (patch-package) keeps chart bitmaps across detach; re-check it applies on
  every react-native-svg upgrade.
- `patches/expo-router+58.0.30.patch`: a recreated activity (display size, language) mounts the new root before the old
  one unmounts, and the old root's unmount left the global `router` throwing «unavailable before the first render»
  for good — every top-bar tap crashed the app. The patch unbinds only the router this root bound
  (`src/native/__tests__/router-bridge.test.tsx`); re-check it on every expo-router upgrade.
- Measure with `scripts/perf.py` (`measure tabs|cabinet|screens|all`, `textures`, `latency`, `profile start|stop`); it
  prints the norms and the median of three passes. `--compare perf/s24-ultra.json` checks against the reference
  phone's baseline (`perf/emulator-pixel.json` is the emulator's, not comparable with the phone); `--save` rewrites a
  baseline — only with a change that deliberately alters transitions. In a local build `perf.py measure … --renders` (or `perf.py renders
  on`) lists what re-rendered and why: `src/perf/PerformanceLogger.ts` and `modules/arcana-perf`, absent from store
  builds. A new heavy component gets one line, `useWhyRender('Name', { ...props })`.
- Guards: `src/perf/__tests__/no-idle-renders.test.tsx` (plain jest, no phone) fails when charts or dials re-render
  on a cabinet visit, a same-data refresh or a tab press; add a new heavy component to it. Before handing over a
  build that touches these areas: `scripts/perf.py measure all --strict` (exit 1 on a norm or a needless re-render).

## App Links

`app.config.ts` claims only the site pages the app opens with its own screens (`APP_PAGES`, `APP_SECTIONS`); the
rest of the site stays in the browser. Add a path there only together with its native target in
`src/native/navigation.ts` `internalTarget` — `navigation.test.ts` checks that every claimed path maps to an app
screen. A change to the list is native: new build.
