# Virtual lists and grids on every host

Goal: long lists, grids and dashboards with several sections scroll smoothly on phone, tablet, web and desktop, at the scale of the Alkhidmah digital platform ("digi"). Researched 2026-12-10 against `effect` 4.2.1, `@nativescript/core` 9.1.3 and MasonKit 1.0.0-beta.135. Claims carry a source. A claim no source states is marked `inferred`.

## TL;DR

- The kit `VirtualList` and `VirtualGrid` are a headless component on a host-free core (`effect/ui/Virtualizer`) plus one DOM mount, `TrackVirtualList`. Only the mount depends on the DOM.
- On MasonHost the mount does not run. `defaultRunsMounts` skips any mount whose name lacks the `@effect/ui-nativescript/` prefix (`packages/ui-nativescript/src/MasonHost.ts:362-379`). The list shows its first `initialCount` rows and never updates. If the mount did run, it would throw at `list.ownerDocument.defaultView` (`node_modules/effect/src/ui/kit/VirtualList.ts:440`).
- The host has a seam for this. `MasonHost` accepts a `runsMounts` function that intercepts mounts by name (`MasonHost.ts:247-253`, `node_modules/effect/src/ui/internal/mountRun.ts:84-92`). `apps/mobile` already uses it for the chart (`apps/mobile/src/chart-canvas/chart-canvas-mounts.ts:33-61`).
- NativeScript ships recyclers too. Core `ListView` 9.x has sections and sticky headers. MasonKit `List` and `ui-collectionview` also exist. None of them can hold an Effect UI subtree per cell without a second render path, and none matches web. They stay an escape hatch (see Options).
- **Proposal:** shared code uses the kit `VirtualList` unchanged on every host. `apps/mobile` stands in a native `TrackVirtualList` that reads scroll, size and layout from MasonKit and sends the same `Virtualizer` messages. The web gets the kit as it is. Dashboards are one scroller per screen. Bounded sections sit before the list, and long sections become flattened rows of the list.

## What digi needs

From an inventory of `~/work/alkhidmah/main_digital-platform` (`apps/native/shared/ui/{kit,shell}`, ADR-0018, `docs/plans/lists-without-counts.md`):

| Need | Screens | Digi today |
| --- | --- | --- |
| One-column list, cursor append, no totals, header/pinned/footer slots | about 25 call sites (`Page.List`, `DataTable`, `ShellList`) | FlashList through 4 wrappers |
| Multi-column cards, column count from measured width (min 340 px) | booking register, jamaah directory, maktab places, org majlis, board agenda | FlashList masonry |
| Sections flattened into one list (`kind: "section" \| "item"`) | finance, inventory, team access, access history | `flattenSections` (`kit/grouped-list.ts:20-32`) |
| Sticky headers, prepend and append paging, keep place on prepend, `scrollToDate` | majlis schedule and program (`AgendaList`) | FlashList `stickyHeaderIndices` |
| Variable-height reader rows, jump to index, report current place | Quran ayat reader (up to 286 rows, 6,236 in the whole corpus) | `Page.List` `onPlace` |
| Scroll restore after a detail route | maktab places, kitab | per-feature hooks, 8 retries at 120 ms |
| Bounded sections in one page scroller | beranda, finance home, booking workspace, majlis ops | `ShellScrollView` + `.map` |
| Horizontal strips and one carousel inside the vertical scroll | beranda rails, carousel | `ShellStrip`, `FlatList` |

Scale: 945 bookings on the busiest date, 26,818 roster rows in prod. The 10× bench has 10,000 bookings on one date and 477,285 roster rows (`docs/plans/lists-without-counts.md:23,39,159`). Page sizes are 20, 30, 50 and 100.

Digi bans nested vertical virtualization by convention. "The list owns the scroll, so no ScrollView may wrap this section" (`features/majlis/ui/majlis-schedule-section.tsx:259`). No screen needs chat-style inverted lists, drag reorder, or sticky headers outside the agenda.

## What the stack offers

### Effect UI

- `Virtualizer` takes `MovedViewport`, `ScrolledViewport`, `MeasuredItems`, `RequestedScroll`, `ScrolledByUser`, `FocusedItem` and `BlurredItems`, and returns a `plan`. The plan holds the item indices, the space `before`, `gaps` and `after`, `offsetOf(index)`, and a resolved scroll `request` (`node_modules/effect/src/ui/Virtualizer.ts:404-447,1230-1301`). It handles keys, measured or exact sizes, lanes (grid rows), sticky indices, `scrollTo` by index, key, offset or end, `followEnd`, and `reserveStart`.
- `VirtualList` draws the plan. It sets padding on `list`, `margin-block-start` on the first item of each disjoint range, and `data-index` on each item. `VirtualList.ts:1343` hard-wires the mount, and the component has no option to swap it. The host can still swap the mount by name.
- The DOM mount reads `getBoundingClientRect`, `scrollTop` and `clientHeight`, and calls `scrollTo`, `ResizeObserver`, `MutationObserver`, `getComputedStyle` (overflow, direction), `requestAnimationFrame`, `matchMedia`, focus APIs, plus `wheel`, `touchmove`, `scroll` and `scrollend` listeners (`VirtualList.ts:432-1205`). Its arguments are a private schema: `id, epoch, measure, inset, first, last, threshold, request, fresh, waiting, scrollContainer, track, absolute, horizontal, head, smooth` (`VirtualList.ts:409-428`).
- Limits: items with a span, masonry, and a list inside another scroller are not supported (`VirtualList.ts:51-61,155-171`). Content before the list inside the viewport is supported and kept in place.
- Upstream `@effect/ui-native` has its own `VirtualList` on the same core for React Native. It uses no mount. It reads `layout` and `scroll` events, sends programmatic scrolls as commands, and draws spacer views. It does not recycle (`https://github.com/Effect-TS/effect/blob/main/packages/ui/native/src/kit/VirtualList.ts`). It shows a measurement loop that works without the DOM: it batches `layout` reports into one `MeasuredItems` per tick and forces `layout: "absolute"` measuring, because positions from separate native layout passes imply no gap.

### MasonHost and MasonKit

| Capability | MasonHost iOS and Android | Source |
| --- | --- | --- |
| Scrolling element | any `overflow: auto \| scroll`, root is a MasonKit `Scroll` | MasonKit `DOCS.md:784ff`, `MasonHost.ts:1109-1115` |
| Scroll offset, size, programmatic scroll | `scrollTop`, `scrollLeft`, `clientHeight`, `scrollHeight`, `scrollTo`, `scrollBy`. A read runs any pending layout first | MasonKit `common.d.ts:263-285`, `common.js:574-660` |
| Scroll event | `scroll`, at most once per frame. The host sends `{top, left}` | `packages/ui-nativescript/src/internal/events.ts:450-459` |
| Item size and position | `getActualSize`, `getMeasuredHeight`, `getLocationRelativeTo`, `layoutChanged` event | MasonKit `common.d.ts:81,356`. Used in `shared-app/src/shared/ui/chart/chart.ts:55-117` |
| Logical padding and margin | `padding-block-*` and `margin-block-*` map to top and bottom | MasonKit `DOCS.md:389` |
| Sticky | `position: sticky`. Upstream fixed #228 (scroll viewport collapse) and #230 (sticky displacement). Whether beta.135 has the fixes is not verified | `index.d.ts:24`, nativescript-mason #228, #230 |
| Globals | `requestAnimationFrame`, `performance`. No `ResizeObserver` (`inferred`) | NativeScript 9.1 announcement |

### NativeScript recyclers

| Recycler | Recycles | Sections and sticky | Grid and horizontal | Fit |
| --- | --- | --- | --- | --- |
| Core `ListView` 9.x (installed) | `UITableView`, `android.widget.ListView` | yes: `sectioned`, `stickyHeader*` | no | each cell needs its own Effect UI root |
| MasonKit `List` (installed, mapped away) | iOS dequeue, Android `onBind` | no | no | `scrollToIndex` is a no-op (`list/common.js:112-119`). The host maps `ul` and `ol` to `Div` because the list drops child views (`internal/elements.ts`) |
| `ui-collectionview` (not installed) | RecyclerView, UICollectionView | no public API | yes: grid, `spanSize`, horizontal | same per-cell root problem, plus a new dependency |

A cell template is `createView(): View`, and reuse arrives as `itemLoading` with the old view (`docs.nativescript.org/ui/list-view`). Effect UI renders a single tree, so each cell would be a separate `MasonHost.mountEffect` root. That root gets new props on reuse, and messages from a row to its page cross roots. Nothing in this repo does this today (`inferred` from a grep of `apps/mobile/src`).

### Desktop hosts

Linux, macOS and Windows run no mounts by default (`LinuxHost.ts:353`, `MacosHost.ts:1082`, `WindowsHost.ts:324`). They have one root scroller rebuilt per flush, wire no scroll events, and their `scrollIntoView` is a no-op (`desktopTree.ts:337-338`). A virtual list there would show its first `initialCount` rows and nothing more.

## Options

|  | A. Kit `VirtualList` everywhere, native mount stand-in | B. Native recycler per platform | C. Own shared list on `Virtualizer` with events |
| --- | --- | --- | --- |
| Shared API | one: the kit | two: kit on web, a custom element on native | one, ours |
| Web quality | the kit as it is: anchoring, focus, a11y, `followEnd` | the kit as it is | we rebuild what the kit has |
| Native recycling | no, windowing only | yes | no |
| Sections, sticky, grid | kit (sticky by CSS, lanes for grid) | ListView: sticky, no grid. CollectionView: grid, no sticky | ours to build |
| New code | one native mount, about 300 lines (`inferred`), in `apps/mobile` | a cell bridge per recycler, an element, a second row API | a component plus a mount for each host |
| Main risk | the mount arguments are private, so an `effect` upgrade can break the stand-in | two render paths for one screen | duplicates the kit |

**Pick A.** One API in shared code, the web untouched, and the native work behind a seam the repo already uses. B pays for recycling that the numbers do not yet ask for. Windowing alone took digi's 127-row wheel to about 29 mounted rows, and the old nstudio windowed list needed about 24 native views for a 640 px viewport (`docs/research/performance.md:77`). B is the escape hatch if the bench shows that creating rows while scrolling drops frames. C rebuilds the kit.

## Design

### Product/UX

#### First draft

```mermaid
flowchart LR
  open[Open screen] --> first[First rows paint within one frame budget]
  first --> scroll[Scroll or fling]
  scroll --> more[Rows appear with no blank band]
  more --> end[Near the end: next page loads, footer spinner]
  scroll --> tap[Tap a row: detail route]
  tap --> back[Back: same place in the list]
  open --> jump[Jump: date, index, selected row]
  jump --> lands[Row lands below the pinned toolbar]
  scroll --> header[Section header pins while its rows pass]
```

Each point answers the four questions:

- Paint: skeleton rows while the first page loads, an empty state when it is empty, an error row with retry when it fails.
- Scroll: rows ahead of the fling are already rendered. The kit renders ahead in the direction of travel by as far as it moved (`VirtualList.ts:123-127`).
- Load more: `Scrolled.last` near `count` sends the next-page message, and the footer shows a spinner. A failed page shows a retry row in the footer.
- Back: the page keeps `first` and `firstOffset` from `Scrolled` and requests `ScrollTarget.Key` with that offset on return (`VirtualList.ts:104-107`). That replaces digi's 8-retry hook.
- Jump: `scrollTo` waits until its target is rendered and measured, then holds it until the user scrolls (`VirtualList.ts:97-102`). That replaces digi's four hand-rolled post-measure jumps.
- Sticky: section headers stay mounted through `sticky`, and CSS `position: sticky` pins them.

#### Simplified

```diff
 open[Open screen] --> first[First rows paint within one frame budget]
 first --> scroll[Scroll or fling]
 scroll --> more[Rows appear with no blank band]
 more --> end[Near the end: next page loads, footer spinner]
 scroll --> tap[Tap a row: detail route]
 tap --> back[Back: same place in the list]
 open --> jump[Jump: date, index, selected row]
 jump --> lands[Row lands below the pinned toolbar]
-scroll --> header[Section header pins while its rows pass]
+scroll --> header[Section header pins while its rows pass: agenda only, phase 2]
```

Digi pins headers on one screen only. Sticky waits for the MasonKit fix check (P4 below) and does not block the first list.

#### Held

Every state in the first draft stays: loading, empty, error, load more, restore, jump. Sticky moves to phase 2 because no phase-1 screen uses it.

### Structure

#### First draft

```text
packages/shared-app/src/
└── shared/ui/
    └── page-list/            new: kit VirtualList + header, pinned, footer, load more
apps/mobile/src/
├── virtual-list/
│   ├── track-virtual-list.ts new: native TrackVirtualList body
│   └── mason-geometry.ts     new: viewport, item rects, scroll for Mason views
└── host-mounts.ts            extended: chart-canvas-mounts.ts becomes one runner for chart + list
apps/linux|macos|windows      render every row, see Decisions
node_modules/effect ui/kit    reused: VirtualList, VirtualGrid, Virtualizer
packages/ui-nativescript      reused: MasonHost runsMounts seam, no edits
```

Leverage lines:

- `shared/ui/page-list`: this repo has no list kit (grep `VirtualList` in `packages/shared-app/src` found nothing). The kit `VirtualList` is headless and has no header or footer slots. Digi's `PageList` shape (pinned, header, footer, empty) is the model.
- `track-virtual-list.ts`: the kit's DOM mount cannot run on Mason views, and its body is private. Upstream `@effect/ui-native` shows the native loop but is built for React Native. `NativeScriptList` in the vendored host is windowing with no scroll or measure source (`packages/ui-nativescript/src/NativeScriptList.ts`).
- `mason-geometry.ts`: wraps the MasonKit APIs listed above. Same duck-typing as `MeasureChartWidth` (`chart.ts:55-77`).

#### Simplified

```diff
 packages/shared-app/src/
 └── shared/ui/
-    └── page-list/            new: kit VirtualList + header, pinned, footer, load more
 apps/mobile/src/
 ├── virtual-list/
-│   ├── track-virtual-list.ts new: native TrackVirtualList body
-│   └── mason-geometry.ts     new: viewport, item rects, scroll for Mason views
+│   └── track-virtual-list.ts new: native TrackVirtualList body, geometry helpers inline
 └── host-mounts.ts            extended: chart-canvas-mounts.ts becomes one runner for chart + list
 apps/linux|macos|windows      render every row, see Decisions
 node_modules/effect ui/kit    reused: VirtualList, VirtualGrid, Virtualizer
 packages/ui-nativescript      reused: MasonHost runsMounts seam, no edits
```

- `page-list` goes. Pages call the kit `VirtualList` directly until two pages repeat the same header, pinned and footer wiring. Then it moves to `shared/ui`, per the FSD rule in `AGENTS.md`.
- `mason-geometry.ts` merges into the mount file. It has one caller.

#### Held

Shared code imports only `effect/ui/kit`, so the dependency rule holds. Vendored packages stay untouched. The web path has no new code.

### Data/Flow

#### First draft

```mermaid
flowchart LR
  api[1. API cursor page] --> model[2. Page model: rows by key]
  model --> flat[3. Flatten sections to rows: kind + key]
  flat --> props[4. VirtualList props: keys, sizes?, sticky]
  props --> plan[5. Virtualizer.plan]
  plan --> view[6. View draws rows in plan.items]
  view --> mount[7. Mount: TrackVirtualList, DOM or Mason]
  mount -->|MovedViewport, MeasuredItems, ScrolledByUser| plan
  plan -->|Scrolled event| model
```

1. Cursor page: digi pages carry no totals (ADR-0018). `count` is the rows loaded so far.
2. The page model keeps rows by key. Appending a page adds keys. Prepending a page also keeps the place, because sizes are stored by key (`Virtualizer.ts` Props `keys`).
3. Flatten: one pass builds `{ kind, key }` rows from sections. It is the `flattenSections` idiom, and it runs once per data change, not per scroll.
4. Props: `keys` always. `sizes` and `measure: false` only for fixed-height lists such as wheels and trees, which skip measuring. `sticky` is the header indices.
5. to 7. are the kit's own loop. On native, step 7 is the stand-in.

Native mount loop:

```text
on mount(list node, args)
  viewport = nearest ancestor whose style overflow-y is auto or scroll
  on viewport scroll (at most once per frame)
    send MovedViewport { start: scrollTop, height: clientHeight, length: scrollHeight,
                         anchor: first visible item from the last measure, edge flags }
    send ScrolledByUser unless this scroll came from our own scrollTo
  on list child layoutChanged, batched to one per tick
    items = list children in plan order -> { index: args.head + i, top, left, size }
    send MeasuredItems { epoch: args.epoch, width: list width, items }
  on args change
    request present -> viewport.scrollTo(Virtualizer.targetOf(...)), mark as ours
    fresh present -> send RequestedScroll
```

The stand-in reads item order from the children instead of `data-index`. It needs no attribute lookup on Mason views. The view draws items in `plan.items` order, and `head` is the first index.

#### Simplified

```diff
 api[1. API cursor page] --> model[2. Page model: rows by key]
-model --> flat[3. Flatten sections to rows: kind + key]
-flat --> props[4. VirtualList props: keys, sizes?, sticky]
+model --> props[3. VirtualList props: keys, sizes?, sticky; sections flattened in the page model]
 props --> plan[5. Virtualizer.plan]
 plan --> view[6. View draws rows in plan.items]
 view --> mount[7. Mount: TrackVirtualList, DOM or Mason]
```

The page model stores the flat rows. A separate flatten step would copy them again on every render.

Dropped from the native loop: focus tracking and smooth `followEnd`. Phones have no Tab order to keep, and no phase-1 screen follows the end. `FocusedItem` and the smooth glide come back if a desktop or tablet keyboard screen needs them.

#### Held

Compute stays where the data lives. Paging and filtering run on the server. The client only flattens and windows. Each fact has one owner. The rows belong to the page model. Scroll position and sizes belong to `Virtualizer.Model` inside the kit component. Restore uses `Scrolled.first` and `firstOffset`, not a mirrored offset.

### Dashboards

One scroller per screen, matching digi's convention:

```text
<viewport overflow-y:auto>          the only vertical scroller
  <SummaryCards/>                   bounded: plain markup, before the list
  <ChartCard/>                      bounded
  <Strip overflow-x:auto/>          horizontal rails are allowed inside
  <VirtualList keys sticky>         the long part: section headers + rows + grid rows as one flat list
    header "Bookings today"  (sticky)
    row | row | row
    header "Jamaah"          (sticky)
    gridRow [card card]             lanes come from CSS grid columns, no column count needed
```

The kit keeps the content before the list in place when it changes size, as the browser's scroll anchoring does (`VirtualList.ts:92-96`). The native stand-in must do the same. It watches `layoutChanged` on the list's previous siblings and corrects `scrollTop` by the change. A screen with two long sections uses one list with both sections flattened into it, never two lists.

Grids: the kit detects lanes from item `left` positions (`Virtualizer.ts` `measured()`), so a CSS grid with equal columns works with no column count. Masonry does not. Digi's booking register uses masonry today.

## Proof plan

Each step ends in a check on the Android bench (`apps/mobile/src/bench.ts`, `scripts/` Android bench, `docs/bench.md`). iOS cannot be built on this Linux host. The iOS check runs in CI or on the Mac.

| Step | Build | Pass |
| --- | --- | --- |
| P1 | Stand-in with scroll and measure, 1,000 fixed-height rows | at most viewport plus overscan rows mounted, no blank band on fling, mount time recorded against the 500-row baseline (about 0.6 s, `docs/research/performance.md:75`) |
| P2 | Variable heights, prepend a page | the row on screen does not move on prepend |
| P3 | 2-lane CSS grid at tablet width | lanes detected, row heights equal the tallest card |
| P4 | Dashboard: bounded sections before the list, sticky headers | a summary card that grows does not shift the rows. The header pins on iOS and Android, or sticky moves out of scope |
| P5 | `scrollTo` by key, restore after back | lands on the key, holds through measuring |
| P6 | Contract test in `apps/mobile` | fails if the kit's `TrackVirtualList` arguments lose a field the stand-in reads, so an `effect` upgrade breaks in CI, not on a phone |

## Decisions

1. **Masonry. Decided: no column masonry on the kit lists.** The kit does not support masonry in one list (`VirtualList.ts:59-60`). A web prototype (2026-12-10, Chromium, `effect` 4.2.1) built it from the kit: N column lists side by side, one `VirtualList` per column, all on one shared `scrollContainer`. It placed 1,000 cards of different heights, each in the column with the smallest estimated height. A run with one column is the baseline. Measured:

   | Check | 1 column | 3 columns on one scroller |
   | --- | --- | --- |
   | Wheel down 60 steps, and offset jumps of 4,000 px: blank px | 0 | 0 |
   | Jump to a card by key: distance from the top | 0 px | 14 to 15 px |
   | Wheel up 30 steps after the jump: steps where a visible card moved more than it should | 0 | 14 to 22 of 30 in each column, up to 1,077 px |
   | An image 200 px above the viewport loads: visible cards moved | 0 | in every column |
   | Restore at offset 30,000: blank px after 2 s | 0 | 700 (one whole column empty) |

   Each list corrects the shared scroller for its own anchor (`VirtualList.ts:594-617`), so one column's correction moves the others. Scrolling down from the top is clean. A jump, a restore, scrolling up into unmeasured cards, or an image loading above the viewport makes the screen jump. Grids ship as equal-lane rows, where each row is as tall as its tallest card. A real masonry needs one tracker that owns every column and keeps one anchor for the whole scroller, like TanStack Virtual's `lanes`. That is a new component on `Virtualizer`, or a feature request to Effect, not N kit lists.

2. **Desktop. Decided: render every row.** Desktop hosts run no mounts and wire no scroll events, so the tasks page draws all rows there (`tracksScroll` in the device snapshot). Windowing on desktop needs scroll events and the same stand-in in vendored `ui-nativescript-desktop` or upstream.
3. **Recycling. Decided: windowing only.** The Android bench mounts at most 20 rows during 20 jumps across 1,000 rows, and a jump lands in 105 ms (median of 3 runs). No frame-drop data asks for core `ListView` or `ui-collectionview`.
