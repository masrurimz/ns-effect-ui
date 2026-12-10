# Pickers: Select, Combobox, DateTime

Status: implemented for Select and DatePicker. Combobox parts are imported but have no wrapper or consumer yet.

## What shipped

effectcn is vendored as owned source under `packages/shared-app/src/shared/ui/effectcn/`. The importer at `scripts/effectcn-import.ts` snapshots the live registry (`scripts/effectcn-snapshot.json`, fetch date plus a sha256 per item and per file), rewrites `#ui/*` and `#lib/cn` imports, strips comments, renames the three `shape` vocabularies, and merges the base theme into `app/styles/tokens.css` inside marked regions. Rerunning it without `--update` reports upstream drift and leaves the tree unchanged. `tailwind-merge` is a dependency of `@ns-effect-ui/shared`.

The published registry contains 18 items that are absent from GitHub HEAD `d5a89cac60962fd95c38fc84bf07d4fc471b243c` (alert, badge, breadcrumb, button-group, card, empty, kbd, pagination, rating, skeleton, spinner, stepper, swipe, table, textarea, time-field, timeline, virtual-grid). The snapshot, not GitHub, is the pinned source.

## Surface rule

`pickerSurface({ host, width, pointer, insideDialog })` in `shared/ui/picker-surface.ts` returns one of three surfaces:

| Surface | When | Rendering |
| --- | --- | --- |
| `popover` | Web, width at least 768, fine pointer, not in a dialog | Kit top-layer anchored popup |
| `sheet` | Device host, coarse pointer, or width below 768 | Kit popup in place (`topLayer: false`) wrapped in `<dialog data-presentation="sheet">` |
| `inline` | Already inside an open dialog | Kit popup in place (`topLayer: false`), no nested dialog |

`PickerSelect` and `PickerDatePicker` in `shared/ui/` take a surface and render the same parts either way. Kit positioners are typed to `div`, so a sheet wraps the positioner in the dialog element instead of replacing it. Callers pass the surface from the actual host: the snapshot query reports `isNative`, and the task composer is a dialog, so its pickers use `inline`.

## Use in the app

The task composer replaced its priority button row with `PickerSelect` and gained a due-date `PickerDatePicker`. The due date is draft state only. The domain, contracts, and database have no due-date field yet, so submitting a task does not persist it. Persistence needs a schema change across those packages.

## MasonKit gaps per picker

| Picker | Gap on device |
| --- | --- |
| Select | No anchored positioning (`TrackPosition` does not run). `inline` and `sheet` avoid it. No keydown on iOS/Android, so picking is tap only. `mousedown` handlers from effectcn rely on the kit mount, which MasonHost skips for browser mounts. |
| Combobox | Imported parts only. No wrapper, so no `inputInPopup` sheet behaviour on device yet. Search input under the phone keyboard is the known risk the design doc called out. |
| DatePicker, DateField, TimeField, Calendar | Calendar cells are buttons, so tap picking works in principle. The typed date input needs a keyboard MasonHost may not deliver on iOS/Android. Date validation (rejecting 31/02) is kit behaviour and runs wherever the kit mount runs. |
| All popups | `position: fixed` becomes `absolute`, `z-index` orders siblings only, and ancestor `overflow` clips in-flow popups. Transitions do not animate. `color-mix()` in the imported theme tokens is not a MasonKit feature; it only affects shadow and brand-soft values that use it. |

## Verification

- `picker-surface.test.ts` covers the surface table.
- `app.test.ts` covers the composer rendering both pickers with initial state. Kit mounts do not run in the scene host, so picking is proven in the browser journey instead.
- The `pickers` journey in `packages/verify/journeys/` signs in, picks High priority and day 20 of the due-date calendar, checks both selections in the composer, creates the task, reloads, and reads the row from Postgres. Screenshots land in `artifacts/verify/pickers/pickers/`.
- Native and desktop hosts are not driven. Android and iOS are build-only in CI.

## Open questions

- Persist the due date end to end, or drop the field from the composer.
- Build the Combobox wrapper with `inputInPopup` on the sheet surface before the first search field needs it.
- Whether desktop hosts should use the popover surface with tap-only navigation or the sheet.
