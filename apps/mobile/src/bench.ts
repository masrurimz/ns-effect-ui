import { MasonHost, NativeScriptList } from '@effect/ui-nativescript';
import type { View as NSView } from '@nativescript/core';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { UiSchema } from 'effect/ui';
import { Html } from 'effect/ui/html';

export type BenchMode = 'rows' | 'list' | 'update';
export type BenchMetric = 'M2' | 'M2v' | 'M3';

const benchModes: Record<string, true> = { rows: true, list: true, update: true };

export function parseBenchMode(value: unknown): BenchMode | null {
  return typeof value === 'string' && Object.hasOwn(benchModes, value) ? (value as BenchMode) : null;
}

export function benchResultLine(metric: BenchMetric, value: number, run: number): string {
  return `BENCH_RESULT ${JSON.stringify({ metric, value, unit: 'ms', run })}`;
}

const emitBenchResult = (metric: BenchMetric, value: number, run: number) => {
  console.log(benchResultLine(metric, value, run));
};

const BenchMessage = UiSchema.TaggedEnum({ BumpRow: {} });
type BenchMessageType = typeof BenchMessage.Type;
type BenchRoot = { send: (message: BenchMessageType) => void };

interface BenchRow {
  readonly id: number;
  readonly label: string;
}

const benchRows: ReadonlyArray<BenchRow> = Array.from({ length: 500 }, (_, index) => ({
  id: index + 1,
  label: `Row ${index + 1}`,
}));

const BenchModel = Schema.Struct({
  version: Schema.Number,
  list: NativeScriptList.VirtualListModel,
});
type BenchModel = typeof BenchModel.Type;

const afterFrame = (callback: () => void) => {
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => callback());
    return;
  }
  setTimeout(callback, 0);
};

const makeBenchComponent = (mode: BenchMode) => {
  return Html.component({
    name: `Bench${mode.charAt(0).toUpperCase()}${mode.slice(1)}`,
    model: BenchModel,
    message: BenchMessage,
  }).make({
    init: () => ({
      version: 0,
      list: NativeScriptList.init({
        totalCount: benchRows.length,
        viewportHeight: 720,
        estimatedItemHeight: 56,
      }),
    }),
    update: {
      BumpRow: ($) => $.evolve({ version: (version) => version + 1 }),
    },
    view: (h, model) => {
      const rowText = (row: BenchRow) => (row.id === 1 ? `${row.label} · v${model.version}` : row.label);
      if (mode === 'list') {
        const window = NativeScriptList.computeWindow(model.list, benchRows);
        return h.main
          .class('flex flex-col bg-background text-foreground w-full')
          .children(
            h.div.attr('style', `height: ${window.topSpacerPx}px`).children(''),
            ...window.visibleItems.map(({ item }) =>
              h.div
                .key(String(item.id))
                .class('flex flex-row items-center gap-3 px-4 py-3 border-b border-border')
                .children(
                  h.span.class('text-sm font-medium').children(rowText(item)),
                  h.span.class('text-xs text-muted-foreground').children(`Badge ${item.id}`),
                  h.button.attr('type', 'button').class('text-xs').children('Action'),
                ),
            ),
            h.div.attr('style', `height: ${window.bottomSpacerPx}px`).children(''),
          );
      }
      return h.main
        .class('flex flex-col bg-background text-foreground w-full')
        .children(
          ...benchRows.map((row) =>
            h.div
              .key(String(row.id))
              .class('flex flex-row items-center gap-3 px-4 py-3 border-b border-border')
              .children(
                h.span.class('text-sm font-medium').children(rowText(row)),
                h.span.class('text-xs text-muted-foreground').children(`Badge ${row.id}`),
                h.button.attr('type', 'button').class('text-xs').children('Action'),
              ),
          ),
        );
    },
  });
};

const startUpdateSamples = (root: BenchRoot, onDone: () => void) => {
  let sample = 1;
  const step = () => {
    if (sample > 20) {
      onDone();
      return;
    }
    const dispatchAt = performance.now();
    root.send(BenchMessage.BumpRow());
    afterFrame(() => {
      emitBenchResult('M3', performance.now() - dispatchAt, sample);
      sample += 1;
      step();
    });
  };
  step();
};

export const runBenchMount = (mode: BenchMode, container: NSView): void => {
  const component = makeBenchComponent(mode);
  const start = performance.now();
  const metric: BenchMetric = mode === 'list' ? 'M2v' : 'M2';
  const program = Effect.scoped(
    Effect.gen(function* () {
      const root = yield* MasonHost.mountEffect(component, {}, container);
      if (mode === 'update') {
        yield* Effect.promise(
          () =>
            new Promise<void>((resolve) => {
              afterFrame(() => startUpdateSamples(root, resolve));
            }),
        );
        return;
      }
      yield* Effect.promise(
        () =>
          new Promise<void>((resolve) => {
            afterFrame(() => {
              emitBenchResult(metric, performance.now() - start, 1);
              resolve();
            });
          }),
      );
    }),
  );
  Effect.runFork(program);
};
