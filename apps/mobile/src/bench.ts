import { MasonHost, NativeScriptList } from "@effect/ui-nativescript";
import type { View as NSView } from "@nativescript/core";
import { Option } from "effect";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const BenchModeSchema = Schema.Literals(["rows", "list", "update"]);

export type BenchMode = typeof BenchModeSchema.Type;

export type BenchMetric = "M2" | "M2v" | "M3";

export type BenchModeInput = string | null | undefined;

export const parseBenchMode = (value: BenchModeInput): BenchMode | null =>
  Option.getOrNull(Schema.decodeUnknownOption(BenchModeSchema)(value));

export const benchResultLine = (
  metric: BenchMetric,
  value: number,
  run: number
): string =>
  `BENCH_RESULT ${JSON.stringify({ metric, run, unit: "ms", value })}`;

const emitBenchResult = (
  metric: BenchMetric,
  value: number,
  run: number
): Effect.Effect<void> => Effect.log(benchResultLine(metric, value, run));

const BenchMessageSchema = UiSchema.TaggedEnum({ BumpRow: {} });

type BenchMessageType = typeof BenchMessageSchema.Type;

interface BenchRoot {
  send: (message: BenchMessageType) => void;
}

interface BenchRow {
  readonly id: number;
  readonly label: string;
}

const benchRows: readonly BenchRow[] = Array.from(
  { length: 500 },
  (_, index) => ({
    id: index + 1,
    label: `Row ${index + 1}`,
  })
);

const BenchModelSchema = Schema.Struct({
  list: NativeScriptList.VirtualListModel,
  version: Schema.Finite,
});

const afterFrame: Effect.Effect<void> = Effect.callback((resume) => {
  if (globalThis.requestAnimationFrame === undefined) {
    resume(Effect.sleep("1 millis"));
  } else {
    requestAnimationFrame(() => {
      resume(Effect.void);
    });
  }
});

const makeBenchComponent = (mode: BenchMode) =>
  Html.component({
    message: BenchMessageSchema,
    model: BenchModelSchema,
    name: `Bench${mode.charAt(0).toUpperCase()}${mode.slice(1)}`,
  }).make({
    init: () => ({
      list: NativeScriptList.init({
        estimatedItemHeight: 56,
        totalCount: benchRows.length,
        viewportHeight: 720,
      }),
      version: 0,
    }),
    update: {
      BumpRow: ($) => $.evolve({ version: (version) => version + 1 }),
    },
    view: (h, model) => {
      const rowText = (row: BenchRow) =>
        row.id === 1 ? `${row.label} · v${model.version}` : row.label;

      if (mode === "list") {
        const window = NativeScriptList.computeWindow(model.list, benchRows);

        return h.main
          .class("flex flex-col bg-background text-foreground w-full")
          .children(
            h.div.attr("style", `height: ${window.topSpacerPx}px`).children(""),
            ...window.visibleItems.map(({ item }) =>
              h.div
                .key(String(item.id))
                .class(
                  "flex flex-row items-center gap-3 px-4 py-3 border-b border-border"
                )
                .children(
                  h.span.class("text-sm font-medium").children(rowText(item)),
                  h.span
                    .class("text-xs text-muted-foreground")
                    .children(`Badge ${item.id}`),
                  h.button
                    .attr("type", "button")
                    .class("text-xs")
                    .children("Action")
                )
            ),
            h.div
              .attr("style", `height: ${window.bottomSpacerPx}px`)
              .children("")
          );
      }

      return h.main
        .class("flex flex-col bg-background text-foreground w-full")
        .children(
          ...benchRows.map((row) =>
            h.div
              .key(String(row.id))
              .class(
                "flex flex-row items-center gap-3 px-4 py-3 border-b border-border"
              )
              .children(
                h.span.class("text-sm font-medium").children(rowText(row)),
                h.span
                  .class("text-xs text-muted-foreground")
                  .children(`Badge ${row.id}`),
                h.button
                  .attr("type", "button")
                  .class("text-xs")
                  .children("Action")
              )
          )
        );
    },
  });

const startUpdateSamples = (root: BenchRoot): Effect.Effect<void> => {
  const step = (sample: number): Effect.Effect<void> => {
    if (sample > 20) {
      return Effect.void;
    }

    const dispatchAt = performance.now();

    return Effect.sync(() => {
      root.send(BenchMessageSchema.BumpRow());
    }).pipe(
      Effect.andThen(afterFrame),
      Effect.flatMap(() =>
        emitBenchResult("M3", performance.now() - dispatchAt, sample)
      ),
      Effect.andThen(step(sample + 1))
    );
  };

  return step(1);
};

export const runBenchMount = (mode: BenchMode, container: NSView): void => {
  const component = makeBenchComponent(mode);
  const start = performance.now();
  const metric: BenchMetric = mode === "list" ? "M2v" : "M2";

  const program = Effect.scoped(
    Effect.gen(function* program() {
      const root = yield* MasonHost.mountEffect(component, {}, container);

      if (mode === "update") {
        yield* startUpdateSamples(root);

        return;
      }

      yield* afterFrame;
      yield* emitBenchResult(metric, performance.now() - start, 1);
    })
  );

  Effect.runFork(program);
};
