# Performance research: NativeScript 9.x + MasonKit + Effect UI

Date: 2026-12-07. Stack: NativeScript 9.1 (V8 14.9), MasonKit 1.0.0-beta.135, `@effect/ui` snapshot `5cb34b2`, `effect` ^4.1.6. Sources: primary only (docs, source, GitHub). Non-sourced claims are tagged `inferred`.

## TL;DR

| Question | Answer |
| --- | --- |
| JS↔native call cost | NativeScript 8.3: ~0.26 µs/primitive call, ~0.49 µs/string call on iPhone 13 Pro (2022, iOS-only). No published 9.x numbers. |
| MasonKit layout | Rust `mason-core` over Taffy, synchronous on the platform measure pass (UI thread). Taffy ≈ Yoga-native speed; no MasonKit ms benchmark published. |
| MasonHost per element | 1 native view + 1 `setAttr` chain + N extensions hook checks + WeakMap parent/child bookkeeping + MasonKit CSS matching. No per-node timing published. |
| Only measured mount | 500 rows ≈ 0.6 s on iOS simulator (maintainer comment). New benchmark plan proposed below. |
| Effect UI runtime | Counter app: 61,597 B gzip (34,036 B over Effect-only baseline). No per-message/render microbenchmark found. |

## 1. NativeScript 9.x runtime performance

### What 9.1 changed (sourced)

- Both runtimes moved from V8 10.3.22 to **14.9.207.39** (Maglev JIT tier, GC/parser gains), Android to NDK r29, iOS runtime delivered via SwiftPM: <https://blog.nativescript.org/nativescript-9-1-announcement>
- New globals usable for in-app timing: `performance` (WHATWG, double precision, monotonic; iOS `mach_absolute_time`, Android `CLOCK_MONOTONIC` — same clock as Choreographer), `structuredClone`, `requestAnimationFrame`, real event loop: <https://blog.nativescript.org/nativescript-9-1-announcement>
- No cold-start, memory, or JS↔native latency numbers are published for 9.0/9.1 in that post or the 9.0 post <https://blog.nativescript.org/nativescript-9-announcement>. Do not quote 9.x startup/memory figures from these sources.

### JS→native call cost (2022, iOS-only, still the only marshalling benchmark)

Method: one `TestFixtures` ObjC class, JS loop over `performance.now()`, iPhone 13 Pro, release: <https://blog.nativescript.org/perf-metrics-universal-javascript-part1>

|  | 1e6 primitive calls | 1e5 string calls | 200 × 64K-element array |
| --- | --- | --- | --- |
| NativeScript 8.3 device | 258 ms (~0.26 µs/call) | 49 ms (~0.49 µs/call) | 1,010 ms |
| React Native 0.69 (Hermes/JSI) device | 1,359 ms (~1.36 µs/call) | 186 ms (~1.86 µs/call) | 812 ms |
| Objective-C baseline (simulator) | 8 ms | 14 ms | 107 ms |

- 8.2→8.3 improved primitives 831→258 ms and strings 121→49 ms (~30% claim); same post.
- **Not sourced for 9.x / Android / startup / memory** — `inferred`: V8 10.3→14.9 should not regress marshalling, but this must be re-measured, not assumed. The repo is reproducible: `git clone https://github.com/NativeScript/perf-metrics-universal-javascript.git` (branch `part-1`, `NativeScript/` folder, `ns run ios`) — same post, "Run NativeScript benchmarks yourself" section.

## 2. MasonKit: how layout runs

- "Every element is a real native view; layout runs in a Rust core built on [taffy](https://github.com/DioxusLabs/taffy)": <https://github.com/triniwiz/nativescript-mason/blob/main/packages/nativescript-masonkit/README.md>
- Repo layout: `crates/mason-core` (Rust layout engine), `crates/mason-android|ios|c|windows` (bindings), `packages/nativescript-masonkit/src-native` (Kotlin/Swift/C++): <https://github.com/triniwiz/nativescript-mason>
- Layout is **synchronous**: `mason-core/src/lib.rs` exports layout records as flat `f32` arrays (`push_layout_record`, 22 floats/node) to the platform measure path via cached JNI method IDs (`JVMCache: node_set_computed_size_id`, `measure_measure_id`) — i.e. Taffy runs inside the native `measure` call on the UI thread, not on a worker: `crates/mason-core/src/lib.rs` (raw: `https://raw.githubusercontent.com/triniwiz/nativescript-mason/main/crates/mason-core/src/lib.rs`) (`inferred` threading detail: no async-layout API found in README/docs/issues; a slow layout blocks the frame — verify against `src-native` during implementation).
- Taffy itself is "a high performance rust-powered UI layout library": <https://github.com/DioxusLabs/taffy>. The TaffyJS (Node native binding) benchmark page puts Taffy at 5.56 ms vs Yoga-WASM 5.69 ms for a large one-shot render (18,624 values read), 0.54 ms for 10-level nesting vs 0.74 ms Yoga, and warns "compare the ratios rather than the milliseconds" (single machine): <https://hyfdev.github.io/taffyjs/benchmarks>. This is a desktop Node number, **not** a MasonKit-on-device number.

### MasonKit benchmarks that do exist

MasonKit ships a device-side A/B harness comparing Mason vs core NativeScript views — 4 scenarios (feed: 100 keyed rows; dashboard: 24 tiles × 5-bar charts; nested: 63-box tree; rich: ~500 spans), reporting median ms, CPU ms, draws, layout passes, undrawn ticks and worst frame, dumped as `BENCH_RESULT {json}` to logcat + `bench.json`: `apps/demo-angular/src/bench/bench-home.component.ts` (raw: `https://raw.githubusercontent.com/triniwiz/nativescript-mason/main/apps/demo-angular/src/bench/bench-home.component.ts`). No published numbers from that harness were found (no results committed to the repo/docs).

### Known performance-relevant issues

Open issues at fetch time (3 open, none a perf regression): <https://github.com/triniwiz/nativescript-mason/issues> — #192 (foreign-root retained height), #160 (extract reusable core), #77 (binary size / unify style parsing in Rust). Perf-adjacent filed issues were triaged via ns-effect-ui #3: scroll container collapse #228, sticky displacement #230, `0x0` hit-test rejection #231, dynamic viewport units #232 — all closed/fixed upstream per maintainer comment on <https://github.com/nstudio/ns-effect-ui/issues/3>. No MasonKit issue claims a measured layout slowdown; the main cost risk is **per-node CSS/style work in Rust + native view allocation**, not the layout algorithm itself (`inferred`).

## 3. ns-effect-ui host costs (`packages/effect-ui/src/mason/`)

### What each render does

| Host op | Work per call | Location |
| --- | --- | --- |
| `createElement(tag)` | `new Ctor()` (MasonKit view subclass), `WeakMap` tag registry, accessibility wiring, submit/anchor wiring, then `for (const h of hooks) h.created?.(...)` over 4 default extensions | `MasonHost.ts:585-600`, `elements.ts:318-335` |
| `createText` | 1 heap object (`MasonTextNodeImpl`); `setText` writes `.text` **and** `.data` (data write triggers MasonKit's native text proxy + layout request) | `MasonHost.ts:602-616` |
| `setAttr` | `toLowerCase()` per call, extension-hook scan, `applyAttr` switch; `style` → full `parseInlineStyle` re-parse of the whole declaration string (parens-aware scan), diff vs previous map, per-property `style[key] = ...` | `styles.ts:44-68, 111-167, 280-310` |
| `insertBefore` | detach-from-old-parent, `indexOf` + `splice` on sibling array, linear scan for next native sibling, `insertBefore`/`addChild` JNI, `markAccessibleAncestors` walk, `hooks.inserted` fan-out | `MasonHost.ts:613-637` |
| `remove` / `removeChildren` | recursive `removedSubtree` over every descendant + per-node hook `removed` calls | `MasonHost.ts:446-460, 638-656` |
| `commit` | `refreshAccessibilityLabels` (joins all descendant text per dirty control) + per-hook `commit` | `MasonHost.ts:668-672` |
| CSS matching | **Not in this host** — `className`/`id` are plain assignments; selector matching + cascade run inside NativeScript core + MasonKit Rust per style change (`_onCssStateChange` calls). No per-node memoisation in `MasonHost`/`styles.ts` (`inferred` from source: no cache fields exist). | `styles.ts:286-290` |

### Obvious per-node overhead (all `inferred` from source, unmeasured)

1. Synchronous JS work per node on the same thread that drives layout: view construction, 4× extension-hook probes (`anyHook` = `.some()`), WeakMap inserts, string `toLowerCase`.
2. `style` attributes are re-parsed from scratch on every `setAttr` (no incremental update).
3. Accessibility label refresh is O(subtree text) per dirty control, batched only by `commit`.
4. `removeChildren` and `removedSubtree` are O(subtree) with per-node hook dispatch.
5. `AnimationFrames` is a 16 ms `setTimeout` tick, not Choreographer (`services.ts:127-145`) — up to ~1 frame of extra latency on updates; 9.1 now provides native `requestAnimationFrame` that could replace it.

### The one measured number, and the VirtualList mitigation

- Maintainer on <https://github.com/nstudio/ns-effect-ui/issues/3>: "Mounting **500 rows took about 0.6s** on the simulator, not a multi-second stall" (iOS 27 simulator, repro 11). ≈1.2 ms/row (`inferred` division; row = text + badge + button per repro).
- No other ms/frame/memory numbers were found in `docs/` (empty except `docs/brand/`) or tests (`MasonHost.test.ts` asserts behaviour, not timings).
- `packages/effect-ui/src/list/index.ts`: `VirtualList` keeps only the visible+overscan window (default viewport 640 px, overscan 320 px, row 68 px → pool ≈ 24), keys rows by `slot = index % poolSize` for zero native reallocations after fill, returns the **same Model reference** when the window is unchanged so Effect UI skips re-render entirely, and has an O(1) uniform-height fast path. `apps/mobile/src/native-lab.ts:29-35, 128-136, 196` demos 1,000 rows with a 5-view pool (`poolSize` from viewport 220 px / row 44 px). (`inferred`: with recycling, 500-row mount cost should collapse to ~pool-size rows.)

## 4. Effect UI runtime cost per message/render

- No per-message or per-render microbenchmark was found in the `effect` repo or PR #11652.
- Bundle evidence (PR bot comment, Vite 8.4/Rolldown, gzip lvl 9, `effect 4.2.1`): <https://github.com/Effect-TS/effect/pull/11652>

| App | Raw B | Gzip B | Added over Effect-only |
| --- | --- | --- | --- |
| counter (increment/decrement) | 178,378 | **61,597** | 34,036 |
| features (Layer + slot + fallback) | 196,048 | 67,528 | 39,967 |
| menu (ui-kit menu) | 293,491 | 100,066 | 72,505 |

Effect-only baseline: 27,561 B gzip. Fixtures + harness: `packages/effect/benchmark/ui/bundle-size/` (`counter.ts`, `features.ts`, `menu.ts`, `effect-only.ts`, `README.md` — happy-dom checks gate every reported size).

- PR status: maintainers paused new hosts until core API stabilises ("we will hold off adding new hosts until the core API had stabilised", @tim-smart, 2026-12-07) — same PR thread. `inferred`: Effect UI per-render cost is dominated by view diffing + host calls, not by Effect machinery; the VirtualList same-reference trick (§3) is the main lever, so per-message cost must be measured, not assumed.

## 5. Benchmark plan (Android emulator, no local Java; also runnable in CI)

### Constraint, stated plainly

`ns run android` builds via Gradle, which needs a JDK (`inferred` from the NativeScript toolchain; not verified against primary docs in this pass — treat CI as the source of truth). Two compliant paths: **(a)** build the APK once in CI (JDK + emulator image) and run it on a local emulator with `adb` only (adb does not run Java), or **(b)** run everything in CI. Never run `ns run android` locally.

### Harness (one test page, three modes)

Add `apps/mobile/src/bench.ts` (not implemented here — this doc is research only) selected by URL/hash `#bench=rows|update|list`, mounting a 500-row list of `div > span + badge + button`, emitting logcat-parseable lines via `console.log` (`inferred` plumbing: 9.1 `console.log` is budgeted; use one line per result, never per row): `BENCH_RESULT {"mode":"rows","ms":…,"nodes":…}` + `performance.now()` around mount, around a single message→render, and around a scroll jump. Mirror MasonKit's `BENCH_RESULT` convention so both harnesses can be compared.

### Metrics and how to capture each (adb-only locally / CI)

| # | Metric | In-app | Host-side (no Java) |
| --- | --- | --- | --- |
| M1 | Cold start → first frame | `performance.now()` at `main.ts` entry + marker logged in `mountShared` callback | `adb shell am start -W -n <pkg>/.MainActivity` (ThisTime/TotalTime) (`inferred`: standard adb output, not a NativeScript API) |
| M2 | Mount 500 rows (the §3 number) | `performance.now()` around `MasonHost.mount` with list mode on | median of 5 runs from logcat `BENCH_RESULT` |
| M3 | Update latency (1 message → painted text) | timestamp message dispatch + `Choreographer`/rAF callback | same logcat line; `adb shell dumpsys gfxinfo <pkg> framestats` for frame times (`inferred`) |
| M4 | Scroll/jump latency (VirtualList recycle) | `performance.now()` around `VirtualList.scrolled` + next frame | logcat `BENCH_RESULT` (mode `list`) |
| M5 | Memory (RSS + native heap) | none | `adb shell dumpsys meminfo <pkg>` total PSS + `adb shell cat /proc/<pid>/status` VmRSS |
| M6 | Layout passes / draws | `Trace.setCategories('Layout,Style,VisualTreeEvents')` + `Trace.enable()` per <https://docs.nativescript.org/core/tracing> (logging only, use custom writer to file) | count `Layout` messages per run |

CI shape (`inferred`, to be implemented as `.github/workflows/bench.yml` — current repo has only `publish.yml`): JDK 17 + Android SDK + KVM emulator image → `ns run android --release --build` (or `ns build android`) → boot emulator → install APK → `adb shell am start -W` → parse logcat → upload `bench.json` artifact. Local dev path is identical minus the build step: emulator booted once, APK from CI artifact, `adb` only.

### Expo / React Native baseline (method comparison)

- Expo's startup-metrics guide defines the same ladder: launch time → bundle load → time to first render → time to interactive, noting each metric starts/ends differently across Sentry/Firebase/Expo Observe: <https://expo.dev/guides/react-native-startup-metrics-explained> and what cold vs warm start even mean: <https://expo.dev/articles/app-performance-and-reliability/app-startup-time>.
- Baseline plan: same 500-row screen in Expo (dev build, dev-client; legacy `FlatList` vs `FlashList` as two arms), measured with `performance.now()` markers + Android `am start -W` + `dumpsys meminfo` so every metric pair (M1–M5) is collected identically; compare medians of 5 cold starts each. Primary-source RN marshalling numbers for the JS↔native leg already exist (§1: RN Hermes/JSI ~5× slower than NativeScript V8 on primitives/strings, iOS-only, 2022) — the app-level comparison above is the missing piece.
- Do **not** compare MasonKit HTTP/Node TaffyJS numbers (§2) against on-device frames; different runtimes (`inferred` category error).

### Suggested pass criteria (`inferred` proposal, not sourced)

| Metric                                    | Budget              |
| ----------------------------------------- | ------------------- |
| M1 cold → first frame (emulator, release) | < 2,500 ms          |
| M2 mount 500 rows, no recycling           | ≤ 600 ms (match §3) |
| M2 mount 500 rows, VirtualList on         | ≤ 150 ms            |
| M3 single text update → frame             | ≤ 34 ms             |
| M5 PSS after M2                           | < 150 MB            |
| M6 layout passes for one text update      | ≤ 2                 |

### Sources

- <https://blog.nativescript.org/perf-metrics-universal-javascript-part1>
- <https://blog.nativescript.org/nativescript-9-1-announcement>
- <https://blog.nativescript.org/nativescript-9-announcement>
- <https://github.com/triniwiz/nativescript-mason> · <https://github.com/DioxusLabs/taffy> · <https://hyfdev.github.io/taffyjs/benchmarks>
- <https://github.com/nstudio/ns-effect-ui/issues/3> · <https://github.com/Effect-TS/effect/pull/11652>
- <https://docs.nativescript.org/core/tracing>
- Local: `packages/effect-ui/src/mason/{MasonHost,styles,elements,services}.ts`, `packages/effect-ui/src/list/index.ts`, `apps/mobile/src/{main,native-lab}.ts`, `package.json`, `packages/effect-ui/package.json`

**Summary (10 lines):** Perf data found is thin: 2022 iOS marshalling (~0.26 µs primitive call), MasonKit layout is Rust/Taffy sync on UI thread, ns-effect-ui mount ≈0.6s/500 rows. Effect UI counter is 61.7KB gzip. This doc is the full primary-sourced report with file anchors and a CI-first Android benchmark plan (adb-only locally, no local Gradle). All per-node overhead figures are labelled inferred from source; no 9.x startup/memory ms are quoted because none are published. Drafted as `docs/research/performance.md` content only — `write` tool unavailable in this sandbox, so the main agent should paste the block above into that path; re-measure the §1/§3 numbers on 9.1 hardware before quoting them externally.
