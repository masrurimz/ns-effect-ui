import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { Canvas } from "effect/ui/html";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { BarChart, MeasureChartWidth } from "./bar-chart.ts";
import type { ChartConfig } from "./chart-config.ts";
import { layoutBarChart } from "./chart-layout.ts";
import { chartPalette } from "./chart-palette.ts";

const config: ChartConfig = {
  done: { label: "Done", tone: "chart-2" },
  open: { label: "Open", tone: "chart-1" },
};

const props = {
  config,
  data: [
    { day: "Mon", done: 1, open: 2 },
    { day: "Tue", done: 3, open: 1 },
  ],
  height: 192,
  id: "day-chart",
  label: "Tasks by Day",
  series: ["open", "done"],
  stacked: true,
  xKey: "day",
};

const emptyProps: typeof props = { ...props, data: [] };

const paintArgs = (selectedIndex: number | null) =>
  Canvas.Paint({
    height: 192,
    listen: ["pointerdown"],
    pixelRatio: "auto",
    // oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- upstream Canvas contract names this field shapes
    shapes: layoutBarChart({
      config,
      data: props.data,
      height: 192,
      palette: chartPalette("light"),
      selectedIndex,
      series: ["open", "done"],
      stacked: true,
      width: 320,
      xKey: "day",
    }).shapes,
    width: 320,
  });

const pressed = {
  alt: false,
  button: 0,
  ctrl: false,
  meta: false,
  pointerId: 1,
  pointerType: "mouse" as const,
  shift: false,
};

describe("BarChart", () => {
  it.effect("selects a bar on pointer press and shows its tooltip", () =>
    Effect.gen(function* run() {
      const scene = yield* HtmlScene.make(BarChart, props);

      scene
        .expectMount(MeasureChartWidth({}))
        .mounted(MeasureChartWidth, 320)
        .expectMount(paintArgs(null))
        .mounted(Canvas.Paint, {
          ...pressed,
          event: "pointerdown",
          x: 60,
          y: 60,
        })
        .expectMount(paintArgs(0))
        .expect(Locator.attr("id", "day-chart-tooltip"))
        .toExist();
    })
  );

  it.effect("shows the empty state without data", () =>
    Effect.gen(function* run() {
      const scene = yield* HtmlScene.make(BarChart, emptyProps);

      scene.expect(Locator.text("No data yet")).toExist();
    })
  );
});
