# Charts for the Effect UI kit

Goal: one chart kit in `effect/ui` that draws with Skia on every host, with a shadcn interface and the HeroUI Pro native feel. It follows the chart kit in digi (`~/work/alkhidmah/main_digital-platform`, `apps/native/shared/ui/kit/chart/`). Researched 2026-12-09.

## What Effect UI and its community already offer

Effect UI ships no chart. It gives two ways in. `Canvas.view` draws a scene of plain-data shapes (`Canvas.Rect`, `Canvas.Circle`, `Canvas.Path`), repaints when the scene changes, reports pointer events in scene coordinates, and a `HtmlScene` test asserts on the scene without a browser (`node_modules/effect/src/ui/html/Canvas.ts:1-55`). `Mount.make` and `Mount.makeStream` hand a host node to an imperative chart library (`node_modules/effect/src/ui/Mount.ts:385,467,674`).

| Project | Charts | Renders with | Runs without a DOM | License | Verdict |
| --- | --- | --- | --- | --- | --- |
| [foldkit-viz](https://github.com/opsydyn/foldkit-viz) 3.0.0 | Line, scatter, bars (grouped, stacked), area, heatmap, histogram, pie-like polar, sankey, treemap, plus a `compilePlot` grammar | SVG strings, Canvas2D `paintPlot(ctx, geometry)` typed without the DOM library, Effect UI SVG builders | Yes for math and Canvas; a test forbids `document` and `window` outside adapters | MIT | Best fit for math and Canvas painting. Five major versions in two weeks, so pin it. Default `makePath` uses `Path2D`. |
| [shadcn-effect](https://github.com/shadcn-labs/shadcn-effect) `ui/chart.ts` | Area, line, bar, pie, radar, radial | SVG and positioned divs, CSS hover tooltips, `foreignObject` | No | MIT | Borrow the API (`ChartConfig`, `ChartContainer`, `ChartTooltipContent`, `ChartLegendContent`) and its tick and monotone-curve math. |
| [effectcn](https://github.com/Effect-TS/effectcn) | None |  |  | No license file | Skip |
| [Maple](https://github.com/MapleTechLabs/maple) | Many, via `@tanstack/charts` | Canvas or SVG inside a Mount | No | FSL-1.1 | Borrow the chart host shape only |
| [repo-dive](https://github.com/kachkaev/repo-dive) dashboard | Stacked area and bar, heatmap | `d3-shape` paths as SVG | Geometry only | BSD-3 | Reference for layout and hover redraw |
| [effect-ui-crossfilter](https://github.com/willium/effect-ui-crossfilter) | Histogram with brush | Vega in `Mount.makeStream` | No | None found | Skip |

The `shared-app` dependency rule in `AGENTS.md` allows only `effect` and our own packages, so importing foldkit-viz there breaks it. Either add foldkit-viz to the allowed list, or vendor the pieces we use under its MIT license.

## Reference: digi's chart kit

digi describes its kit as "shadcn-shaped parts on HeroUI Native Pro's engine" (`apps/native/shared/ui/AGENTS.md:18`). Stack: `@shopify/react-native-skia` 2.14, `victory-native` 42, Reanimated 4.7, and on the web `canvaskit-wasm` 0.41, loaded lazily on first chart mount (`skia-loader.web.ts:8-19`).

```tsx
<BarChart
  label="Allocated, last 14 days"
  data={points}
  xKey="label"
  config={{ value: { label: "Allocated", tone: "chart-1" } }}
  height={160}
>
  <ChartGrid />
  <ChartXAxis />
  <ChartYAxis />
  <ChartBar dataKey="value" />
  <ChartTooltip />
</BarChart>
```

- **Config:** `ChartConfig<T> = { [numericKey]: { label, tone } }` (`chart-config.ts:9-13`).
- **Roots:** `BarChart`, `LineChart`, `AreaChart`, `ComposedChart`, `Sparkline`, `PieChart`, `RadarChart`, `RadialChart`, `ChartStrip`. Each root requires `label` and takes `height` (default 192), `summary`, and `animation="disable-all"`.
- **Parts:** `ChartGrid`, `ChartXAxis` (5 ticks), `ChartYAxis` (4 ticks), `ChartBar` (radius 6), `ChartLine` (`monotoneX`, 2 px, draw-in), `ChartArea` (gradient), `ChartTooltip` (dot or line indicator, crosshair on line and area). `ChartLegend` and `ChartCenter` sit outside the canvas.
- **Layers:** parts publish into a per-root store. A canvas layer draws, and an overlay layer (tooltip, legend) is plain UI above it (`chart-render.ts:7-52`).
- **Feel:** 600 ms grow-in, 700 ms line draw-in, inactive items dim to 0.35 over 150 ms. On the web, hover and tap; on native, tap or long-press to scrub. React re-renders only when the focused index changes. Reduced motion turns all of it off.
- **Tones:** `chart-1`, `chart-1-soft`, `chart-quiet`, `chart-2` to `chart-5`, plus `primary`, `destructive`, `muted`. Colours resolve once into a palette and are converted from oklch to rgba, because Skia rejects oklch (`chart-color.ts:2-13`).
- **Ports directly:** the pure modules `chart-plot`, `chart-ticks`, `chart-model`, `chart-select`, `chart-color`, and the hand-drawn polar and strip layouts. **Must be rewritten:** cartesian series drawing, since victory-native is React Native only.

HeroUI Pro native adds the defaults digi follows: 10 px muted ticks with no axis lines, grid at muted 30–40 %, bar radius 4–12 on the top of a stack, an area gradient from opacity 0.7 to 0.02, and a 100 ms long-press to select ([heroui.pro native line chart](https://heroui.pro/docs/native/components/line-chart), [bar chart](https://heroui.pro/docs/native/components/bar-chart)).

## Renderer: Canvas2D, Skia on both sides

`@nativescript/canvas` 3.0.26 implements the web Canvas2D API on Skia GPU, needs NS 9.1 (we pin `~9.1.3`), and draws off the UI thread ([docs](https://canvas.nativescript.org/canvas/performance)). The browser `<canvas>` speaks the same API, so one `paint(ctx, layout, palette)` function serves both hosts.

| Host | Draws with | Status |
| --- | --- | --- |
| Web | Browser Canvas2D (Skia in Chromium) | `effect/ui/html/Canvas` `Canvas.Paint` works unmodified |
| iOS, Android | `@nativescript/canvas` | Needs an app-level adapter, see below |
| Windows, Linux desktop | `@nativescript/canvas` supports them | Blocked: our desktop hosts have no element seam (`ui-nativescript-desktop/src/MacosHost.ts:134`) |
| macOS desktop | none | `@nativescript/canvas` has no macOS build |

Web choice: digi loads CanvasKit WASM (about 2.9 MB gzipped) for pixel-identical Skia text. Browser Canvas2D costs 0 bytes and is already Skia in Chromium, though Safari and Firefox antialias slightly differently. Start with Canvas2D. Switch to CanvasKit only if text metrics visibly diverge.

### Native seam (no vendored edit)

`Canvas.Paint` (`node_modules/effect/src/ui/html/Canvas.ts:751-856`) needs `getContext("2d")`, `width` and `height`, `getBoundingClientRect`, `setPointerCapture`, and pointer events with `{ signal }` teardown. `@nativescript/canvas` covers the drawing calls, including `measureText`. Gaps and fixes:

1. **Mounts are skipped.** MasonHost runs only `@effect/ui-nativescript/*` mounts by default (`packages/ui-nativescript/src/MasonHost.ts:360-375`). Pass a custom `runsMounts` that also runs `Canvas.Paint` and waits for the canvas `ready` event.
2. **No `ownerDocument`.** Pass a numeric `pixelRatio` (`Screen.mainScreen.scale`) instead of `"auto"`, and avoid `Image` shapes.
3. **`addEventListener` takes no `{ signal }`.** NativeScript's signature is `(name, callback, thisArg, once)`. Shim it in a subclass so listeners detach on unmount.
4. **Mapping:** a subclass `ChartCanvasView` in `apps/mobile`, registered via `MasonHost.run(App, {}, { host: { elements: { canvas: ChartCanvasView }, runsMounts } })` (`apps/mobile/src/main.ts:131`, `MasonHost.ts:312,525-535`). Later, upstream it as a `canvasExtension` beside `svgExtension`.

Pointer event payloads (`pointerId`, `button`) from `@nativescript/canvas` are unverified. `Canvas.Paint` falls back safely if they are missing.

## Theme: Weft shadcn values, hex only

[Weft](https://weft.kndwin.dev/guide/theming) is an MIT design system for Effect UI with 12-step Radix scales and a shadcn theme. Its native engine targets React Native (`@effect/ui-native`), not NativeScript, and it ships only as `pkg.pr.new` previews (commit `516b051`). Copy its values into `tokens.css`. Do not depend on its packages.

MasonKit `color` and `background-color` accept only names, hex, `rgb()`, `rgba()`, and `hsl()`; `oklch()` fails silently on native (`.agents/skills/masonkit/references/styling/typography.md:288`). Skia rejects oklch too. Weft's values are hex, so they fit.

| Token | Weft step | Light | Dark |
| --- | --- | --- | --- |
| `--background` | Gray 2 / 1 | `#f9f9f9` | `#111111` |
| `--foreground` | Gray 12 | `#202020` | `#eeeeee` |
| `--card` | Gray 1 / 2 | `#fcfcfc` | `#191919` |
| `--primary` / `--primary-foreground` | Accent 9 / contrast | `#171717` / `#ffffff` | `#e5e5e5` / `#171717` |
| `--secondary`, `--muted` | Gray 3 | `#f0f0f0` | `#222222` |
| `--muted-foreground` | Gray 11 | `#646464` | `#b4b4b4` |
| `--accent` | Gray 4 | `#e8e8e8` | `#2a2a2a` |
| `--destructive` | Danger 9 | `#e5484d` | `#e5484d` |
| `--success` / `--warning` | Green 9 / Amber 9 | `#30a46c` / `#ffc53d` | same |
| `--border` / `--input` | Gray 6 / 7 | `#d9d9d9` / `#cecece` | `#3a3a3a` / `#484848` |
| `--ring` | Accent 11 | `#646464` | `#b4b4b4` |
| `--chart-1` | Blue 9 | `#0090ff` | `#3b9eff` |
| `--chart-2` | Green 9 | `#30a46c` | `#33b074` |
| `--chart-3` | Amber 11 (Amber 9 is too pale on white) | `#ab6400` | `#ffca16` |
| `--chart-4` | Rose 9 | `#e93d82` | `#ee518a` |
| `--chart-5` | Accent 9 | `#171717` | `#e5e5e5` |
| `--chart-grid` | Gray 5 | `#e0e0e0` | `#313131` |
| `--chart-axis` | Gray 11 | `#646464` | `#b4b4b4` |

Dark series use step 10. Radius: control 8, container 14. Shadow and a 150 ms motion step come from the same theme.

## Native renderer size

Measured from the npm tarballs on 2026-12-09.

| Option | npm package | Native code per device | Gradients | Text | Desktop |
| --- | --- | --- | --- | --- | --- |
| `@nativescript/canvas` 3.0.26 (Skia) | 123 MB tarball, 242 MB unpacked | Android arm64: 26.5 MB of `.so` uncompressed (`libcanvasnative.so` 23.8 MB + V8 bridge 2.7 MB); iOS framework fetched by SwiftPM, not measured | Yes | Yes | Windows, Linux |
| `@nativescript-community/ui-canvas` 4.6.57 | 0.6 MB unpacked, Apache-2.0, iOS and Android | None: it wraps Android `Canvas` and iOS Core Graphics | Yes (`LinearGradient`) | Yes (`drawText`) | No |
| MasonHost `svgExtension` (already in `packages/ui-nativescript`) | 0 | None: CAShapeLayer on iOS, Android `Drawable` | No, fallback colour | No, use HTML labels | No |
| SVG string in `img` via MasonKit | 0 | None | Yes | Yes | Windows, Linux per MasonKit docs |

`ui-canvas` exposes the Android Canvas API on both platforms, not Canvas2D. A thin adapter that implements the Canvas2D subset foldkit-viz's `paintPlot` calls (`save`, `restore`, `setTransform`, `beginPath`, `moveTo`, `lineTo`, `bezierCurveTo`, `arc`, `rect`, `fill`, `stroke`, `fillText`, `measureText`, `clip`) keeps one painter for web and native.

## Plan

1. Tokens: apply the table above to `tokens.css` and its `@theme inline` block.
2. Pure core in `shared/ui/chart/`: port digi's `chart-plot`, `chart-ticks`, `chart-model`, `chart-select`, and `chart-color` as plain functions over Schema types, with their tests.
3. Painter: `paint(ctx, layout, palette)` for bars, lines, areas, grid, and crosshair on Canvas2D. Text goes through `measureText` and `fillText`.
4. Components: a `BarChart` and `LineChart` root with `ChartConfig`, parts as props, and tooltip and legend as kit HTML (`Popover` for tap). Each root carries a `label`, a summary, and a data table for screen readers.
5. Native host: `ChartCanvasView` plus the `runsMounts` gate in `apps/mobile`.
6. Desktop: keep the `Meter` bar chart as the fallback until the desktop hosts gain an element seam.
