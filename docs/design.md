# ns-effect-ui template design

Goal: one Effect UI codebase that runs on web, iOS and Android, and later on desktop. One `Html.component` tree, one stylesheet and one test suite. Bun is the package manager. The template must also measure its own performance.

Research behind this doc: `docs/research/effect-ui-4.2-delta.md`, `docs/research/toolchain.md`, `docs/research/performance.md`.

## Decision 1: where the native host code comes from

The clone has `packages/effect-ui` (about 18,000 lines). It targets the `@effect/ui` snapshot `5cb34b2`. Effect UI has since shipped inside `effect@4.2.0` as `effect/ui`. The shipped API breaks every import, `Renderer.Host.createElement`, `createContainer` and `h.keepAlive`.

| Option | Cost | Risk |
| --- | --- | --- |
| A. Keep `packages/effect-ui` on `5cb34b2` | None today | The snapshot is frozen and gets no fixes. Every app written now must be migrated later. |
| B. Port `packages/effect-ui` to 4.2 by hand | About 25 import sites, plus API changes in 5 hosts and their tests | We would duplicate work the author already finished. |
| **C. Vendor nstudio's own 4.2 port** (`nstudio/effect`, branch `feat/ui-nativescript-postcss`, path `packages/ui/nativescript`, about 15,100 lines) | Copy it in as a workspace package named `@effect/ui-nativescript` and fix 1 type error | It has not run on a device yet (Effect-TS/effect#11654). The upstream merge is paused (#11652). |

**Pick: C.** The prototype is measured. It typechecks against the published `effect@4.2.1` with 1 error, in `src/internal/svg.ts:862` (an Android `Drawable.extend` typing). The package keeps its upstream name. When the upstream merge lands, we delete the vendored folder and depend on npm. App code does not change.

Desktop hosts come from `feat/ui-nativescript-desktop` (`packages/ui/nativescript-desktop`) in a later unit, behind the same rule.

## Product/UX: the developer walk

### First draft

```mermaid
flowchart TD
  A[git clone, bun install] --> B[bun run dev:web: edit App.ts in the browser]
  B --> C[bun run test: Play tests in Node]
  C --> D[bun run android or ios: ns run on a device]
  D --> E[bench: open the Lab tab and read the numbers]
```

### Simplified

```diff
 A[git clone, bun install] --> B[bun run dev:web: edit App.ts in the browser]
 B --> C[bun run test: Play tests in Node]
-C --> D[bun run android or ios: ns run on a device]
-D --> E[bench: open the Lab tab and read the numbers]
+C --> D[git push: CI builds the Android APK and the iOS simulator app]
+D --> E[bun run bench:android: adb installs the CI APK, runs the bench and prints JSON]
```

### Held

- `ns run android` needs Gradle and a JDK. For machines without a JDK, CI builds the APK and the local step uses only `adb`. A developer with a JDK can still run `bun run android`.
- iOS needs macOS. CI uses a `macos-latest` runner. Nobody here builds iOS locally.
- The mistake: running `bun run android` with no JDK. The `ns` CLI reports the missing JDK itself. The README states the CI path first.

## Structure

### First draft (the clone as it is)

```text
ns-effect-ui/
├── packages/effect-ui/     reused: nstudio host, 5cb34b2 API (18k lines)
├── packages/shared-app/    reused: sample app, Play tests
├── apps/web/               reused
├── apps/mobile/            reused: main.ts, sample app tab + native-lab.ts (409 lines)
├── apps/macos, windows, linux/
└── .github/workflows/publish.yml   publishes the npm package
```

### Simplified

```diff
 ns-effect-ui/
-├── packages/effect-ui/     reused: nstudio host, 5cb34b2 API (18k lines)
+├── packages/ui-nativescript/   vendored: nstudio 4.2 port, upstream name @effect/ui-nativescript
 ├── packages/shared-app/    reused: sample app, Play tests
+│                           extended: 4.2 imports (effect/ui, effect/ui/html, effect/ui/kit)
 ├── apps/web/               reused
-├── apps/mobile/            reused: main.ts, sample app tab + native-lab.ts (409 lines)
+├── apps/mobile/            extended: main.ts mounts the sample app only; bench.ts mounts the bench screen
 ├── apps/macos, windows, linux/
-└── .github/workflows/publish.yml   publishes the npm package
+└── .github/workflows/
+    ├── ci.yml              new: bun check + test, Android APK, iOS simulator build
+    └── bench.yml           new: emulator bench, uploads bench.json
```

- `native-lab.ts` is a demo of host features, not template content. Deleting it removes 409 lines and the second tab. The bench screen replaces its 1,000-row list.
- `publish.yml` publishes a library, and a template publishes nothing.
- Desktop apps stay. They move to `@effect/ui-nativescript-desktop` in unit 5. Until then they stay on the old package, so the template ships `packages/effect-ui` until unit 5 deletes it. **Alternative:** drop desktop now and re-add it in unit 5. It is simpler, but you asked for every platform, so I kept it.
- Leverage, the `new` nodes: `bench.ts` reuses the shared `VirtualList` and `performance.now()` from NativeScript 9.1. `ci.yml` has no NativeScript sample to copy (toolchain.md §2). It follows the GitHub runner docs and the Norrix fallback.

### Held

The 30-second test: a new reader opens `packages/shared-app/src/components/App.ts` and sees the whole app. `apps/*/src/main.ts` only mounts it.

## Data/Flow

### First draft

```mermaid
flowchart LR
  M[Schema model + messages in shared-app] -->|1 update| U[pure update]
  U -->|2 view| V[Html.component tree]
  V -->|3a BrowserHost| W[DOM]
  V -->|3b MasonHost| N[MasonKit native views]
  N -->|4 Taffy layout, sync on UI thread| P[pixels]
  U -->|5 Command| S[Platform services: Haptics, Clipboard]
  S -->|6 WebPlatformLayer / NativePlatformLayer / TestLayer| X[OS API]
```

### Simplified

Nothing to cut. Each step has one owner. The model lives in shared-app. The host owns only rendering. Platform services sit behind one Layer per target. Transform 4 is the main performance risk, because Taffy runs inside the native measure pass on the UI thread (performance.md §2). The bench measures it directly.

### Held

Play tests cover steps 1, 2 and 5 in Node. The device bench covers steps 3b and 4. Nothing in Node covers the native bridge, so the CI device build is that check.

## Performance plan

The published data is thin (performance.md). The only app-level number is "500 rows ≈ 0.6 s" on an iOS simulator (ns-effect-ui#3). So the template measures, using the same harness against the same Expo baseline.

| # | Metric | How it is measured | Budget (proposal) |
| --- | --- | --- | --- |
| M1 | Cold start to first frame | `adb shell am start -W` plus an in-app `performance.now()` mark | < 2,500 ms on the emulator |
| M2 | Mount 500 rows, plain | `performance.now()` around the mount | ≤ 600 ms |
| M2v | Mount 500 rows, `VirtualList` | same | ≤ 150 ms |
| M3 | One message to a painted frame | dispatch mark plus `requestAnimationFrame` | ≤ 34 ms |
| M5 | Memory after M2 | `adb shell dumpsys meminfo`, total PSS | < 150 MB |

Each bench prints one `BENCH_RESULT {json}` line to logcat. `bench:android` collects the median of 5 runs. The Expo baseline is the same screen in `effect-monorepo-template/apps/native`, collected by the same script. That is a separate unit, so the comparison uses the same method on both sides.

## Work units

Each unit ends in a check and is committed before the next one starts.

| # | Unit | Check |
| --- | --- | --- |
| 0 | Bun conversion (done): workspaces, `bun.lock`, type references | `bun run check` green on 7 workspaces (measured). Tests: 216 of 217 pass, and `vite.config.test.ts` cannot resolve `postcss` |
| 1 | Fix the `postcss` resolution and delete `publish.yml`, `native-lab.ts` and the Lab tab | `bun run check`, then `bun run test`, all green |
| 2 | Vendor `packages/ui-nativescript` from `8902a9e`, fix `svg.ts:862`, move shared-app, web and mobile to `effect@4.2.x` | check plus the shared-app Play tests and the vendored package's own tests |
| 3 | `bench.ts` + `bench:android` script | Node test of the result parser. The device run follows in unit 4 |
| 4 | `ci.yml` + `bench.yml` on GitHub Actions | A green run with the APK and `bench.json` as artifacts. Local: `adb install` and `bench:android` on the emulator |
| 5 | Desktop: vendor `nativescript-desktop`, then delete `packages/effect-ui` | check. The Linux app runs here if `@nativescript/linux` starts |
| 6 | Expo baseline in the bench | `bench.json` for both stacks, same method |

Throughput checkpoint:

- **Blocking first steps.** Units 1 and 2 come first. Every later unit imports the 4.2 package.
- **Independent workstreams.** After unit 2, units 3, 4 and 5 touch disjoint files (`apps/mobile/src/bench.ts`, `.github/`, `apps/desktop*` with `packages/`).
- **Shared mutable state.** Root `package.json` scripts and `bun.lock`. One integration owner (me) edits them, and workers never do.
- **Smallest safe decomposition.** One worker for units 1 and 2, because the code is coupled. Then three in parallel.

## Open decisions for you

1. Host source C (vendor the 4.2 port). It is recommended. A and B are in the table above.
2. Keep desktop in the template (recommended, per your goal), or cut it until unit 5.
3. CI needs a GitHub repo. A private repo under your account is assumed, and nothing is pushed before you approve.
4. The Expo baseline (unit 6): include it now or later.
