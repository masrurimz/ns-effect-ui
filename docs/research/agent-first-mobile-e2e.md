# Agent-first mobile E2E testing

Researched 2026-12-10. Question: which tool lets a coding agent drive the NativeScript app on Android (and later iOS) through a structured view of the screen, instead of raw `adb` plus logcat, and also leaves a replayable test for CI?

## Answer

Use [callstack/agent-device](https://github.com/callstack/agent-device) as the device layer. It is a Node CLI, an MCP server (`agent-device mcp`) and a typed Node API over one runtime. It reads the accessibility tree, gives the agent short `@ref`s, prints a UI diff after each action, and saves the session as an `.ad` script that `agent-device replay` runs in CI. It can also export Maestro YAML. It needs no Java, which matters on this host.

Add [e2e-inc/e2e](https://github.com/e2e-inc/e2e) later only if the team wants TypeScript test files with `agent.act` steps that replay from a cache with no model call. It runs on agent-device for mobile. It is pre-1.0.

## Measured on this repo

Probe on 2026-12-10, AVD `doton_api35`, debug APK from `apps/mobile`, `agent-device@0.21.48`.

| Step | Result |
| --- | --- |
| `open org.nativescript.effectui --foreground` | 4.2 to 6.0 s, returns the first snapshot |
| `snapshot -i` | 0.10 to 0.23 s, 530 characters, 15 visible nodes |
| `press label="Sign up" --settle` | 0.9 to 1.5 s, settled after 654 to 748 ms, prints a 3-line diff |
| `fill @e16 probe@example.com --settle` | 0.9 s |
| `replay signup.ad` | 4 steps in 3.4 s |
| `uiautomator dump` on the emulator the other session used | 1.95 s, 11 KB of XML |

The dump time comes from a different emulator, so it is not a like-for-like speedup. The snapshot size is the clear gain: 530 characters of refs against 11 KB of XML per look.

The MasonHost screen is visible to the tree. Buttons, text fields and text come through with their labels:

```text
@e8 [button] "Sign in"
@e10 [button] "Sign up"
@e14 [group] "Email"
@e16 [text-field] "you@example.com" [editable]
@e22 [button] "Sign in"
```

The saved script keys each step on role and label, with a fallback, not on coordinates:

```text
open "org.nativescript.effectui" --relaunch
press "role=\"button\" label=\"Sign up\" || label=\"Sign up\""
fill "role=\"edittext\" label=\"you@example.com\" editable=true || label=\"you@example.com\" editable=true" "probe@example.com"
close
```

Two weak points showed up. The email field is found by its placeholder text, which breaks when the copy changes. `label="Sign up"` matches both the tab and the submit button, and the script relies on sibling order to pick the tab.

## Selectors on NativeScript

This decides how stable any tree-based tool is.

- `data-testid` in the shared app maps to NativeScript `testID` (`packages/ui-nativescript/src/internal/styles.ts`).
- On iOS, `testID` sets `UIView.accessibilityIdentifier` (`@nativescript/core/ui/core/view/index.ios.js`). Every iOS tool reads that as `id`.
- On Android, `testID` only calls `View.setTag` (`@nativescript/core/ui/core/view/index.android.js`). It never becomes a resource-id or a content description. The dump above shows zero app resource-ids. Only Detox reads view tags ([Detox test-ID guide](https://wix.github.io/Detox/docs/guide/test-id)).
- On Android, `aria-label` maps to `accessibilityLabel`, which NativeScript writes to `contentDescription` ([helpers.android.ts](https://raw.githubusercontent.com/NativeScript/NativeScript/main/packages/core/application/helpers.android.ts)). Maestro, Appium, mobile-mcp and agent-device all read that.

So on Android the stable selector is a label, not a test id. Give each control an agent must reach a unique `aria-label`. That also fixes the two weak points above and improves real accessibility. A second option is to change MasonHost so `data-testid` also sets a resource-id or content description, but `packages/ui-nativescript` is vendored and must not be edited here.

## Host constraint

Java is banned on this host except for the Android build. That rules out several tools for local agent loops.

| Tool | Runtime | Usable here |
| --- | --- | --- |
| Maestro CLI and `maestro mcp` | JVM, Java 17+ ([install](https://docs.maestro.dev/maestro-cli/how-to-install-maestro-cli)) | No |
| Arbigent | Kotlin/JVM ([repo](https://github.com/takahirom/arbigent)) | No |
| Android Studio Journeys | Android Studio ([docs](https://developer.android.com/studio/gemini/journeys)) | No |
| agent-device, mobile-mcp, appium-mcp, Midscene | Node | Yes |
| DroidRun / Mobilerun, android-agent, Android-MCP | Python | Yes |
| adb-mcp | Go binary | Yes |

agent-device can export Maestro YAML, so Maestro Cloud stays open for CI without Maestro on this machine.

## Landscape

Sorted by fit for this repo.

| Tool | Sees the screen by | Agent interface | Replay artifact | Platforms | Notes |
| --- | --- | --- | --- | --- | --- |
| [agent-device](https://github.com/callstack/agent-device) | A11y tree, screenshots as evidence | CLI, MCP, Node API | `.ad` scripts, Maestro YAML export | Android, iOS, more | MIT. v0.21.48 on 2026-12-09. Worktree-scoped device claims for parallel agents. iOS from Linux through a remote proxy or a device cloud |
| [e2e](https://github.com/e2e-inc/e2e) | A11y locators plus agent | TS SDK, CLI, MCP | TS tests, `.e2e/cache` replay with no model | Android, iOS, web | Apache-2.0, pre-1.0. Mobile runs on agent-device |
| [mobile-mcp](https://github.com/mobile-next/mobile-mcp) | A11y tree, screenshot fallback | MCP primitives (list elements, tap, type, swipe, logs, crashes, batch) | None | Android, iOS | Apache-2.0. Closest drop-in for the current adb loop, but nothing to commit |
| [appium-mcp](https://github.com/appium/appium-mcp) | UiAutomator2 / XCUITest page source, optional vision | MCP | Generated Java/TestNG | Android, iOS | Apache-2.0, v2.1.5 on 2026-12-07. Vision find took 12.6 to 17.4 s per element in its own benchmark |
| [Midscene.js](https://github.com/web-infra-dev/midscene) | Screenshots and a vision model only | TS SDK, YAML, CLI | YAML or TS, re-grounded each run | Android (adb), iOS (WDA) | MIT. Fallback for screens with no usable tree. Pays a model per step |
| [Mobilerun (DroidRun)](https://github.com/droidrun/mobilerun) | Tree plus screenshots, `--vision-only` mode | CLI, Python, MCP via cloud | Macros, trajectories | Android, iOS | MIT. Installs a Portal helper app on the device |
| [google/artemis](https://github.com/google/artemis) | Element indices, visual fallback | MCP, CLI | Traces in its console | Android | Apache-2.0. Runs its own LLM agent loop, so it does not use your coding agent |
| [mobile-agent-testers](https://github.com/pierridotite/mobile-agent-testers) | Screenshots, element names in traces | GitHub Actions, Claude Code plugin | Compiles exploration traces to Maestro flows | Android replay, iOS explore | MIT. Persona-based bug hunting, not a regression suite |
| [Android-MCP](https://github.com/CursorTouch/Android-MCP), [adb-mcp](https://github.com/iksnerd/adb-mcp), [android-agent](https://github.com/vaibhavreddys/android-agent) | `uiautomator dump`, screenshot fallback | MCP | None | Android | Small projects. Useful as ideas, not as a base |
| [Maestro](https://github.com/mobile-dev-inc/Maestro) | A11y tree, AI commands use screenshots | MCP (`inspect_screen`, `run` YAML), CLI, Studio | YAML flows | Android, iOS simulator | Apache-2.0, 2.13.0 on 2026-11-27. JVM, so not usable here |
| [Detox](https://github.com/wix/Detox) + [`@nativescript/detox`](https://docs.nativescript.org/plugins/detox) | Gray-box native client in the app | Jest, no agent surface | Jest tests | Android, iOS | MIT. Only tool whose Android `by.id` reads NativeScript `testID`. Needs a test build |
| [Firebase App Testing Agent](https://firebase.google.com/docs/app-distribution/android/app-testing-agent) | Gemini on cloud devices | Firebase CLI | YAML cases, cached actions | Android | Preview, cloud only |
| [Revyl](https://docs.revyl.com/reference/mcp-tools), [Momentic](https://momentic.ai/docs/core-concepts/agentic-testing) | Vision grounding | MCP or SDK | YAML or scripts | Android, iOS | Commercial cloud |

iOS needs a macOS host for the simulator with every tool. From Linux the options are agent-device's [remote proxy](https://agent-device.dev/docs/remote-proxy), [Expo EAS Simulators](https://docs.expo.dev/eas/simulators/how-to/verify-a-change-with-an-agent) (which drive the device through agent-device), or [Limrun](https://github.com/limrun-inc/mcp).

## What practitioners say on X

- Maestro now pitches the same loop: the agent saves its steps as a flow, and CI reruns the file ([Maestro](https://x.com/maestro__dev/status/2128146433677103602)).
- Expo launched cloud simulators for agents on Linux and Windows, with agent-device as the driver ([Expo](https://x.com/expo/status/2120924981618229474)).
- The `e2e` launch frames the split as deterministic plus agentic steps in one test file ([Oskar Kwasniewski](https://x.com/o_kwasniewski/status/2105675143464763540)).
- Exploration traces that compile to a replayable flow keyed on element names, not coordinates, are the new pattern ([Pierridotite](https://x.com/Pierridotite/status/2125943447374725483)).
- Callstack uses agent-device to flag missing accessible names and small tap targets ([Callstack](https://x.com/callstackio/status/2123695827780858087)).

## Follow-up

`docs/design-journey-drivers.md` takes a different path from `.ad` scripts. The existing journey files run unchanged on the web and on Android, and agent-device is the Android driver under `packages/verify`. The verify skill documents the commands. Logcat stays for crashes and `BENCH_RESULT` lines.

## Sources

Primary sources are linked inline. NativeScript source facts come from `apps/mobile/node_modules/@nativescript/core/ui/core/view/` in this repo and from [NativeScript core on GitHub](https://github.com/NativeScript/NativeScript/tree/main/packages/core/ui/core/view). Star counts and release dates were read from the GitHub pages on 2026-12-10.
