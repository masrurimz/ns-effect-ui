import { describe, expect, it } from "@effect/vitest";
import * as Predicate from "effect/Predicate";
import type { Canvas } from "effect/ui/html";

import type { ChartConfig } from "./chart-config.ts";
import { hitTest, layoutBarChart } from "./chart-layout.ts";
import { chartPalette } from "./chart-palette.ts";

// oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- upstream Canvas contract names this type Shape
type CanvasDrawItem = Canvas.Shape;

const config: ChartConfig = {
  done: { label: "Done", tone: "chart-2" },
  open: { label: "Open", tone: "chart-1" },
};

const data = [
  { day: "Mon", done: 3, open: 2 },
  { day: "Tue", done: 0, open: 1 },
];

const emptyData: readonly { day: string; done: number; open: number }[] = [];

const layoutFor = (selectedIndex: number | null) =>
  layoutBarChart({
    config,
    data,
    height: 200,
    palette: chartPalette("light"),
    selectedIndex,
    series: ["open", "done"],
    stacked: true,
    width: 320,
    xKey: "day",
  });

const isBar = (item: CanvasDrawItem): item is Canvas.Rect | Canvas.Path =>
  (Predicate.isTagged("Path")(item) || Predicate.isTagged("Rect")(item)) &&
  "fill" in item &&
  item.fill !== undefined;

const barsOf = (drawn: readonly CanvasDrawItem[]) => drawn.filter(isBar);

describe("layoutBarChart", () => {
  it("stacks series values to the row total", () => {
    const bars = barsOf(layoutFor(null).shapes);

    expect(bars).toHaveLength(3);

    const [openSegment, doneSegment] = bars;

    if (
      openSegment !== undefined &&
      Predicate.isTagged("Rect")(openSegment) &&
      doneSegment !== undefined &&
      Predicate.isTagged("Path")(doneSegment)
    ) {
      expect(openSegment.height).toBeCloseTo((2 / 6) * 166, 5);
      expect(openSegment.y + openSegment.height).toBeCloseTo(174, 5);

      const doneTop = doneSegment.commands.at(2);

      if (doneTop !== undefined && Predicate.isTagged("QuadTo")(doneTop)) {
        expect(doneTop.y).toBeCloseTo(174 - (5 / 6) * 166, 5);
      }
    }
  });

  it("dims bars outside the selection to thirty five percent alpha", () => {
    const bars = barsOf(layoutFor(0).shapes);

    expect(bars.at(0)?.fill).toBe("#0090ff");
    expect(bars.at(2)?.fill).toBe("rgba(0,144,255,0.35)");
  });

  it("hit tests a point against the bar bands", () => {
    const { hits } = layoutFor(null);

    expect(hitTest(hits, 60, 60)).toBe(0);
    expect(hitTest(hits, 240, 60)).toBe(1);
    expect(hitTest(hits, 2, 2)).toBeNull();
  });

  it("shows no data yet for empty data", () => {
    const layout = layoutBarChart({
      config,
      data: emptyData,
      height: 200,
      palette: chartPalette("light"),
      selectedIndex: null,
      series: ["open", "done"],
      stacked: true,
      width: 320,
      xKey: "day",
    });

    const firstDrawn = layout.shapes.at(0);

    expect(layout.hits).toEqual([]);

    if (firstDrawn !== undefined && Predicate.isTagged("Text")(firstDrawn)) {
      expect(firstDrawn.content).toBe("No data yet");
    }
  });
});
