# Toolchain research — Bun + NativeScript CLI + off-box builds

Scope: ONE Effect UI codebase (Web + iOS + Android/desktop) via NativeScript 9.1 +
MasonKit. Rule: every claim cites a URL or
file path; anything else is marked `inferred`.

## Local facts (the repo as it stands)

- `package.json:6` pins `"packageManager": "bun@1.4.4"`; `bun.lock` exists at repo
  root — converted from upstream pnpm (README Quick Start still says pnpm, stale).
- `apps/mobile/package.json`: `@nativescript/core ~9.1.3`, `@nativescript/vite 8.0.18`,
  `vite ^8.0.0`, `effect ^4.1.6`; scripts `ios`/`android`/`windows`/`linux` all run
  `ns run <platform> --no-hmr` (`apps/mobile/package.json:7-10`).
- `apps/mobile/nativescript.config.ts:8-9` sets `bundler: 'vite'` +
  `bundlerConfigPath: 'vite.config.mts'`.
- `apps/mobile/vite.config.mts:13-14` sets `NS_VENDOR_EXCLUDE` (root-only deps such
  as vitest/happy-dom must not be pre-bundled); line 34 `resolve.dedupe` pins
  `@nativescript/core`, MasonKit, `effect`, `@effect/ui` to ONE copy; lines 36-40
  widen `server.fs.allow` to the workspace root so symlinked workspace packages
  (`@nstudio/nativescript-effect-ui`, `@ns-effect-ui/shared`) resolve in dev.
- Only CI today is npm publishing (`.github/workflows/publish.yml`, `ubuntu-latest`,
  pnpm + `pnpm check`/`pnpm test`) — no mobile build CI exists yet.

## 1. Bun workspaces + the NativeScript CLI (`nativescript` npm, 9.x)

NativeScript docs CLI Basics list the valid managers: `npm`, `yarn`, `pnpm`, `bun`
(https://docs.nativescript.org/guide/cli-basics). The older config reference page
still lists only `@type 'npm' | 'yarn' | 'pnpm' | 'yarn2'` for
`cli.packageManager` (https://docs.nativescript.org/configuration/nativescript) —
treat that page as lagging, not authoritative.

Bun support shipped as an experiment: NativeScript/NativeScript#10397 reported
`bun is not a valid package manager`; nativescript-cli#5791 added it, merged
2024-04-05, "Falls back to `npm` commands when Bun does not have an analogous
command" (https://github.com/NativeScript/nativescript-cli/pull/5791). The
`NodePackageManager` shells to literal `npm` commands
(https://raw.githubusercontent.com/NativeScript/nativescript-cli/main/lib/node-package-manager.ts),
so `ns platform add` etc. go through whatever manager the CLI was told to use.

Consequence for THIS repo:

- `ns package-manager set bun` once, then normal `ns run …` commands. The CLI is a
  globally installed npm package (`npm install -g nativescript`,
  https://docs.nativescript.org/setup/linux); Bun as *workspace* manager does not
  require Bun as the CLI's own runtime. `inferred`: running the CLI itself under
  `bunx` is untested — install it with npm as docs say, let it drive Bun for
  installs.
- Bun's default layout is hoisted; strict isolation (`node_modules/.bun` virtual
  store, pnpm-style) is opt-in — https://bun.com/docs/pm/isolated-installs. This
  workspace does NOT enable it (no `nodeLinker`/`isolatedInstalls` in
  `package.json`), so `apps/mobile/node_modules/` shows normal top-level links
  (`@nativescript/`, `@effect/`, …) in the working tree.
- If isolated installs were enabled, `inferred` risks would be: Vite pre-bundling
  walking `node_modules/.bun`, and NativeScript's platform-include scanner missing
  workspace-symlinked deps. The repo already guards the first via
  `NS_VENDOR_EXCLUDE` + `resolve.dedupe` (`apps/mobile/vite.config.mts:13-14,34`)
  and `@nativescript/vite` documents `NS_VENDOR_INCLUDE`/`NS_VENDOR_EXCLUDE` for
  exactly this (https://docs.nativescript.org/configuration/vite).
- `@nativescript/vite` monorepo story is "bring your own": it documents framework
  flavors from `typescriptConfig({ mode })` upward
  (https://docs.nativescript.org/configuration/vite) and never promises Bun/pnpm
  node_modules layouts. The local config compensating for that (fs.allow to
  workspace root) is evidence, not upstream support. Net: Bun works for installs
  and typecheck/test today; every `ns …` invocation that mutates the tree should
  be re-verified after any layout change. `inferred` — no device build has been
  run in this checkout.

## 2. Android on Linux — JDK, and why not on this machine

NativeScript Linux setup: "A JDK version 8 or greater is required", example
installs OpenJDK 17 (https://docs.nativescript.org/setup/linux). The macOS setup
page is stricter and more useful: "Using JDK 21 is highly recommended as the
nativescript-bundled version of gradle is compatible" (https://docs.nativescript.org/setup/macos).
The bundled Gradle is 8.9 (https://raw.githubusercontent.com/NativeScript/android/main/gradle/wrapper/gradle-wrapper.properties).
`inferred` JDK choice: **21** (Gradle 8.9 supports it; the "8+" floor is stale docs).

Without a local JDK, Android builds run off-box:

- **GitHub Actions (recommended, free on public repos):** `ubuntu-latest` runners
  ship the Android SDK and hardware acceleration for emulator tests
  (https://docs.github.com/en/actions/reference/runners/github-hosted-runners).
  Bake versions with `actions/setup-java@v4` (JDK 21), `actions/setup-node@v4`,
  `setup-bun` (or `oven-sh/setup-bun@v2`), `bun install --frozen-lockfile`, then
  from `apps/mobile`: `ns run android --no-hmr` (debug smoke) or `ns build android`.
  `inferred` recipe — no upstream NativeScript sample workflow was found; adapt
  the nativescripting.com Fastlane + GitHub Actions pattern
  (https://nativescripting.com/posts/nativescript-ci-cd-with-fastlane-and-github-actions).
- **Norrix cloud builds** (https://docs.norrix.net/): managed macOS runners,
  `npm i -g @norrix/cli`, `norrix build android release` / `norrix build android
  release --apk`; `--local` flag mirrors the cloud pipeline locally
  (https://docs.norrix.net/cli/build/). Handles signing/store submission too;
  zips the project and uploads, so it sidesteps the local JVM entirely.
- Verify anywhere with `ns doctor android` → "No issues were detected"
  (https://docs.nativescript.org/setup/linux).

## 3. iOS — macOS/Xcode only

"A Mac is required to build projects that use native iOS code"
(https://docs.nativescript.org/setup/linux); the macOS page lists Xcode,
cocoapods, xcodeproj gems, ruby 3.3+ (https://docs.nativescript.org/setup/macos).
CI options, both first-class:

- **GitHub Actions macOS runners:** labels `macos-latest` (M1) / `macos-15` /
  `macos-26` / `macos-15-intel` exist; caveat — arm64 runners have no static
  UDID, `macos-15-intel` keeps UID `4203018E-…` for simulator signing
  (https://docs.github.com/en/actions/reference/runners/github-hosted-runners).
  Same recipe as Android but `runs-on: macos-latest` + Xcode select + pods.
- **Norrix:** `norrix build ios release appstore`, App Store Connect API-key or
  manual `.p12`+profile signing, `--simulator` for E2E (https://docs.norrix.net/cli/build/).
- NativeScript Preview (no Mac, dev-only) is the documented fallback for simple
  apps (https://docs.nativescript.org/setup/linux).

## 4. Vite HMR on device; why the template uses `--no-hmr`

HMR is the default path: "Starting with NativeScript CLI 9.1, the Vite dev server
is fully integrated — `ns debug ios/android` start the dev server, pick a free
port, and connect the device" (https://docs.nativescript.org/configuration/vite).
`--no-hmr` is offered as the "Standard dev workflow (non-HMR)" for debugging,
and the CLI supplies port/staging/adb-reverse mechanics
(https://docs.nativescript.org/configuration/vite#dev-server-and-hmr).

This repo ships every script with `--no-hmr` (`apps/mobile/package.json:7-10`,
plus `apps/linux/README.md:23`, `apps/windows/README.md:23`) while the upstream
README advertises scripting agents with `@nativescript/vite` HMR
(`README.md:131`). `inferred` reconciliation — the Vite docs' troubleshooting
section reads as a catalog of exactly why CI/devbots avoid it: the HMR deps
bundle is evaluated on device at startup and Node-only packages in
`dependencies` crash it; a dev build bakes the dev-server URL in and dies when
the `ns` session that owns the server exits; Android dev starts can crash on
failed `adb reverse` (https://docs.nativescript.org/configuration/vite#android-notes).
So: `--no-hmr` = deterministic full rebuild, no live dev-server process to babysit.
Keep it for CI and for any run with no attached developer. Interactive local
device work can drop the flag (`ns debug ios/android`, HMR default).

## 5. Tests that need no device

`vitest.config.ts:5` includes `packages/**/*.test.ts` + `apps/mobile/*.test.ts`;
run with `vitest run --maxWorkers=2` (root `package.json:12`). 17 spec files:

- `packages/shared-app/src/components/App.test.ts` — portable Effect UI `Play`
  tests: `Play.make(PulseApp, {})`, deterministic click/type/submit, asserting
  Haptics Layer calls. Imports `Locator`, `Play`, `TestHost` from
  `@effect/ui/testing` (line 6) and `makeTestPlatformLayer` from
  `@nstudio/nativescript-effect-ui/platform` (line 9). The canonical pattern per
  upstream: Story/Scene/Play with `it.effect` from `@effect/vitest`
  (https://github.com/Effect-TS/ui/blob/main/ai-docs/src/10_ui/50_testing.ts).
- `packages/effect-ui/src/testing/MockMasonHost.ts` — in-memory MasonKit view +
  dialog presenter for Vitest: header comment "testing `MasonHost` in Node
  (Vitest) without an iOS/Android runtime"; exports `MockMasonView`,
  `MockDialogRecord`, `textContentOf`, `findViews`. Re-exported at
  `@nstudio/nativescript-effect-ui/testing` (`packages/effect-ui/package.json`
  exports, `./testing` → `./src/testing/index.ts`).
- 16 host specs under `packages/effect-ui/src/**` exercise `MasonHost`, dialogs,
  top-layer, SVG, select, media, services, PostCSS/values, platform intl — all
  via `MockMasonHost` + `makeTestPlatformLayer`, zero simulators.
- `apps/mobile/vite.config.test.ts` — Node-only PostCSS/Tailwind→Mason pipeline
  tests (no device, no JS runtime beyond Vitest).

`inferred` coverage gap: nothing here exercises the real native bridge, so
green Vitest ≠ green device build; treat CI device builds (Norrix `--simulator`/
`--emulator` artifacts per https://docs.norrix.net/cli/build/) as the bridge check.
