import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Mount, UiSchema } from "effect/ui";
import { Canvas, Html, HtmlSubscription } from "effect/ui/html";

import { ChartConfigSchema } from "./chart-config.ts";
import { hitTest, layoutBarChart } from "./chart-layout.ts";
import { chartPalette } from "./chart-palette.ts";

export const BarChartRowSchema = Schema.Record(
  Schema.String,
  Schema.Union([Schema.String, Schema.Finite])
);

export type BarChartRow = typeof BarChartRowSchema.Type;

export const BarChartPropsSchema = Schema.Struct({
  config: ChartConfigSchema,
  data: Schema.Array(BarChartRowSchema),
  height: Schema.Finite,
  id: Schema.String,
  label: Schema.String,
  series: Schema.Array(Schema.String),
  stacked: Schema.Boolean,
  xKey: Schema.String,
});

export type BarChartProps = typeof BarChartPropsSchema.Type;

export const BarChartModelSchema = Schema.Struct({
  dark: Schema.Boolean,
  selectedIndex: Schema.NullOr(Schema.Finite),
  width: Schema.Finite,
});

export type BarChartModel = typeof BarChartModelSchema.Type;

export const BarChartMessageSchema = UiSchema.TaggedEnum({
  ChangedScheme: { dark: Schema.Boolean },
  Cleared: {},
  Measured: { width: Schema.Finite },
  Selected: { index: Schema.Finite },
});

export type BarChartMessage = typeof BarChartMessageSchema.Type;

interface MeasurableNode {
  readonly addEventListener?:
    | ((type: string, listener: () => void) => void)
    | undefined;
  readonly clientWidth?: number | undefined;
  readonly getActualSize?: (() => { readonly width: number }) | undefined;
  readonly getBoundingClientRect?:
    | (() => { readonly width: number })
    | undefined;
  readonly removeEventListener?:
    | ((type: string, listener: () => void) => void)
    | undefined;
}

const measureNodeWidth = (node: MeasurableNode): number => {
  if (node.getBoundingClientRect !== undefined) {
    const { width } = node.getBoundingClientRect();

    if (width > 0) {
      return width;
    }
  }

  if (node.getActualSize !== undefined) {
    const { width } = node.getActualSize();

    if (width > 0) {
      return width;
    }
  }

  if (node.clientWidth !== undefined && node.clientWidth > 0) {
    return node.clientWidth;
  }

  return 0;
};

export const MeasureChartWidth = Mount.makeStream(
  "MeasureChartWidth",
  { args: {} },
  (node: MeasurableNode & Element, _args, changes) =>
    Stream.callback<number>((queue) =>
      Effect.gen(function* runMeasure() {
        let lastWidth = 0;

        let observer: ResizeObserver | undefined;

        const send = () => {
          const width = Math.round(measureNodeWidth(node));

          if (width > 0 && width !== lastWidth) {
            lastWidth = width;
            Queue.offerUnsafe(queue, width);
          }
        };

        const onLayoutChanged = () => {
          send();
        };

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            observer?.disconnect();

            if (node.removeEventListener !== undefined) {
              node.removeEventListener("layoutChanged", onLayoutChanged);
            }
          })
        );
        yield* Effect.sync(() => {
          send();

          if (typeof ResizeObserver !== "undefined") {
            try {
              observer = new ResizeObserver(send);
              observer.observe(node);
            } catch {
              observer = undefined;
            }
          }

          if (node.addEventListener !== undefined) {
            node.addEventListener("layoutChanged", onLayoutChanged);
          }
        });
        yield* Stream.runForEach(changes, () => Effect.void);
      })
    )
);

const fallbackWidth = 320;

export const BarChart = Html.component({
  message: BarChartMessageSchema,
  model: BarChartModelSchema,
  name: "BarChart",
  props: BarChartPropsSchema,
}).make({
  init: () => ({ dark: false, selectedIndex: null, width: 0 }),
  subscriptions: () => [
    HtmlSubscription.onMediaQuery("(prefers-color-scheme: dark)", (dark) =>
      BarChartMessageSchema.ChangedScheme({ dark })
    ),
  ],
  update: {
    ChangedScheme: ($, { dark }) => $.evolve({ dark }),
    Cleared: ($) => $.evolve({ selectedIndex: null }),
    Measured: ($, { width }) => $.evolve({ width }),
    Selected: ($, { index }) =>
      $.evolve({
        selectedIndex: $.model.selectedIndex === index ? null : index,
      }),
  },
  view: (h, model) => {
    const width = model.width > 0 ? model.width : fallbackWidth;

    const palette = chartPalette(model.dark ? "dark" : "light");

    const layout = layoutBarChart({
      config: h.props.config,
      data: h.props.data,
      height: h.props.height,
      palette,
      selectedIndex: model.selectedIndex,
      series: h.props.series,
      stacked: h.props.stacked,
      width,
      xKey: h.props.xKey,
    });

    const selectedRow =
      model.selectedIndex === null
        ? undefined
        : h.props.data.at(model.selectedIndex);

    return h.figure
      .id(h.props.id)
      .class("flex flex-col gap-3 w-full")
      .children(
        h.figcaption
          .class("text-base font-bold text-foreground")
          .children(h.props.label),
        h.props.data.length === 0
          ? h.p.class("text-sm text-muted-foreground").children("No data yet")
          : h.div.class("flex flex-col gap-3 w-full").children(
              h.div
                .class("w-full")
                .onMount(
                  MeasureChartWidth({}).pipe(
                    Mount.map((measuredWidth) =>
                      BarChartMessageSchema.Measured({
                        width: measuredWidth,
                      })
                    )
                  )
                )
                .children(
                  Canvas.view(h, {
                    height: h.props.height,
                    onPointerDown: ({ x, y }) => {
                      const index = hitTest(layout.hits, x, y);

                      return index === null
                        ? BarChartMessageSchema.Cleared()
                        : BarChartMessageSchema.Selected({ index });
                    },
                    pixelRatio: "auto",
                    // oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- upstream Canvas contract names this field shapes
                    shapes: layout.shapes,
                    width,
                  })
                    .attr("role", "img")
                    .attr("aria-label", h.props.label)
                    .children(h.props.label)
                ),
              h.div.class("flex flex-row flex-wrap gap-3").children(
                h.props.series.map((key) => {
                  const seriesConfig = h.props.config[key];

                  const color = seriesConfig
                    ? palette.series[seriesConfig.tone]
                    : palette.series["chart-1"];

                  return h.div
                    .class("flex flex-row items-center gap-1.5")
                    .children(
                      h.span
                        .class("h-2.5 w-2.5 rounded-sm")
                        .style({ backgroundColor: color }),
                      h.span
                        .class("text-xs text-muted-foreground")
                        .children(seriesConfig?.label ?? key)
                    );
                })
              ),
              selectedRow === undefined
                ? undefined
                : h.div
                    .id(`${h.props.id}-tooltip`)
                    .attr("role", "status")
                    .class(
                      "rounded-md border border-border bg-card px-2.5 py-1.5 text-xs shadow"
                    )
                    .children(
                      h.p
                        .class("font-semibold text-foreground")
                        .children(String(selectedRow[h.props.xKey] ?? "")),
                      h.props.series.map((key) => {
                        const seriesConfig = h.props.config[key];

                        const color = seriesConfig
                          ? palette.series[seriesConfig.tone]
                          : palette.series["chart-1"];

                        return h.div
                          .class(
                            "flex flex-row items-center justify-between gap-3"
                          )
                          .children(
                            h.div
                              .class("flex flex-row items-center gap-1.5")
                              .children(
                                h.span
                                  .class("h-2.5 w-2.5 rounded-sm")
                                  .style({ backgroundColor: color }),
                                h.span.children(seriesConfig?.label ?? key)
                              ),
                            h.span.children(String(selectedRow[key] ?? 0))
                          );
                      })
                    ),
              h.table
                .class("sr-only")
                .children(
                  h.caption.children(h.props.label),
                  h.thead.children(
                    h.tr.children(
                      h.th.children(""),
                      ...h.props.series.map((key) =>
                        h.th.children(h.props.config[key]?.label ?? key)
                      )
                    )
                  ),
                  h.tbody.children(
                    h.props.data.map((row) =>
                      h.tr.children(
                        h.th.children(String(row[h.props.xKey] ?? "")),
                        ...h.props.series.map((key) =>
                          h.td.children(String(row[key] ?? 0))
                        )
                      )
                    )
                  )
                )
            )
      );
  },
});
