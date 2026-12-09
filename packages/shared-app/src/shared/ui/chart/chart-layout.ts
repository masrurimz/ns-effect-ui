import { Canvas } from "effect/ui/html";

import type { ChartConfig } from "./chart-config.ts";
import { withAlpha } from "./chart-palette.ts";
import type { ChartPalette } from "./chart-palette.ts";
import { bandScale, linearScale, niceTicks } from "./chart-scale.ts";

// oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- upstream Canvas contract names this field shapes
type CanvasDrawItem = Canvas.Shape;

export interface BarChartHit {
  readonly h: number;
  readonly index: number;
  readonly w: number;
  readonly x: number;
  readonly y: number;
}

export interface BarChartLayout {
  readonly hits: readonly BarChartHit[];
  // oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- upstream Canvas contract names this field shapes
  readonly shapes: readonly CanvasDrawItem[];
}

export interface LayoutBarChartOptions<Row> {
  readonly config: ChartConfig;
  readonly data: readonly Row[];
  readonly height: number;
  readonly palette: ChartPalette;
  readonly selectedIndex: number | null;
  readonly series: readonly string[];
  readonly stacked: boolean;
  readonly width: number;
  readonly xKey: string;
}

const marginLeft = 36;

const marginRight = 8;

const marginTop = 8;

const marginBottom = 26;

const axisFont = "11px sans-serif";

const barRadius = 4;

const roundedTopPath = (
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string
): CanvasDrawItem => {
  const radius = Math.min(barRadius, height / 2, width / 2);

  if (radius <= 0) {
    return Canvas.Rect({ fill, height, width, x, y });
  }

  return Canvas.Path({
    commands: [
      Canvas.PathCommand.MoveTo({ x, y: y + height }),
      Canvas.PathCommand.LineTo({ x, y: y + radius }),
      Canvas.PathCommand.QuadTo({ cpx: x, cpy: y, x: x + radius, y }),
      Canvas.PathCommand.LineTo({ x: x + width - radius, y }),
      Canvas.PathCommand.QuadTo({
        cpx: x + width,
        cpy: y,
        x: x + width,
        y: y + radius,
      }),
      Canvas.PathCommand.LineTo({ x: x + width, y: y + height }),
      Canvas.PathCommand.Close(),
    ],
    fill,
  });
};

const seriesValues = (
  row: Record<string, string | number>,
  series: readonly string[]
): readonly number[] =>
  series.map((key) => {
    const value = Number(row[key] ?? 0);

    return Number.isFinite(value) && value > 0 ? value : 0;
  });

const rowTotal = (values: readonly number[], stacked: boolean): number => {
  let total = 0;

  if (stacked) {
    for (const value of values) {
      total += value;
    }
  } else {
    total = Math.max(0, ...values);
  }

  return total;
};

const topSeriesIndex = (
  values: readonly number[],
  stacked: boolean
): number => {
  if (!stacked) {
    return -1;
  }

  let top = -1;

  for (const [seriesIndex, value] of values.entries()) {
    if (value > 0) {
      top = seriesIndex;
    }
  }

  return top;
};

const segmentFill = (
  config: ChartConfig,
  palette: ChartPalette,
  key: string,
  dimmed: boolean
): string => {
  const seriesConfig = config[key];

  const toneColor = seriesConfig
    ? palette.series[seriesConfig.tone]
    : palette.series["chart-1"];

  return dimmed ? withAlpha(toneColor, 0.35) : toneColor;
};

export const layoutBarChart = <Row extends Record<string, string | number>>(
  options: LayoutBarChartOptions<Row>
): BarChartLayout => {
  const {
    config,
    data,
    height,
    palette,
    selectedIndex,
    series,
    stacked,
    width,
    xKey,
  } = options;

  const plotLeft = marginLeft;

  const plotRight = Math.max(plotLeft + 1, width - marginRight);

  const plotTop = marginTop;

  const plotBottom = Math.max(plotTop + 1, height - marginBottom);

  const plotWidth = plotRight - plotLeft;

  const plotHeight = plotBottom - plotTop;

  if (data.length === 0) {
    return {
      hits: [],
      // oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- upstream Canvas contract names this field shapes
      shapes: [
        Canvas.Text({
          align: "center",
          baseline: "middle",
          content: "No data yet",
          fill: palette.axis,
          font: axisFont,
          x: width / 2,
          y: height / 2,
        }),
      ],
    };
  }

  let maxValue = 0;

  let integer = true;

  for (const row of data) {
    const values = seriesValues(row, series);

    const total = rowTotal(values, stacked);

    if (total > maxValue) {
      maxValue = total;
    }

    if (!values.every(Number.isInteger)) {
      integer = false;
    }
  }

  const ticks = niceTicks(maxValue, 4, { integer });

  const domainMax = ticks.at(-1) ?? 1;

  const yScale = linearScale(0, domainMax, plotBottom, plotTop);

  const bands = bandScale(data.length, plotWidth);

  const marks: CanvasDrawItem[] = [];

  for (const tick of ticks) {
    const y = yScale(tick);

    marks.push(
      Canvas.Path({
        commands: [
          Canvas.PathCommand.MoveTo({ x: plotLeft, y }),
          Canvas.PathCommand.LineTo({ x: plotRight, y }),
        ],
        lineWidth: 1,
        stroke: palette.grid,
      }),
      Canvas.Text({
        align: "right",
        baseline: "middle",
        content: String(tick),
        fill: palette.axis,
        font: axisFont,
        x: plotLeft - 6,
        y,
      })
    );
  }

  const hits: BarChartHit[] = [];

  for (const [index, row] of data.entries()) {
    const bandX = plotLeft + bands.position(index);

    hits.push({
      h: plotHeight,
      index,
      w: bands.step,
      x: plotLeft + index * bands.step,
      y: plotTop,
    });

    const values = seriesValues(row, series);

    const topIndex = topSeriesIndex(values, stacked);

    let cumulative = 0;

    for (const [seriesIndex, key] of series.entries()) {
      const value = values.at(seriesIndex) ?? 0;

      if (value <= 0) {
        continue;
      }

      const base = stacked ? cumulative : 0;

      const yTop = yScale(base + value);

      const yBottom = yScale(base);

      const segmentHeight = Math.max(0, yBottom - yTop);

      const dimmed = selectedIndex !== null && selectedIndex !== index;

      const fill = segmentFill(config, palette, key, dimmed);

      const isTop = stacked ? seriesIndex === topIndex : true;

      marks.push(
        isTop
          ? roundedTopPath(bandX, yTop, bands.bandwidth, segmentHeight, fill)
          : Canvas.Rect({
              fill,
              height: segmentHeight,
              width: bands.bandwidth,
              x: bandX,
              y: yTop,
            })
      );
      cumulative += value;
    }

    marks.push(
      Canvas.Text({
        align: "center",
        baseline: "top",
        content: String(row[xKey] ?? ""),
        fill: palette.axis,
        font: axisFont,
        x: plotLeft + bands.center(index),
        y: plotBottom + 6,
      })
    );
  }

  return {
    hits,
    // oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- upstream Canvas contract names this field shapes
    shapes: marks,
  };
};

export const hitTest = (
  hits: readonly BarChartHit[],
  x: number,
  y: number
): number | null => {
  for (const hit of hits) {
    if (x >= hit.x && x < hit.x + hit.w && y >= hit.y && y < hit.y + hit.h) {
      return hit.index;
    }
  }

  return null;
};
