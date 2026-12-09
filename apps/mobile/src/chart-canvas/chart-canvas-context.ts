import {
  Align,
  Cap,
  Direction,
  Join,
  LinearGradient,
  Matrix,
  Paint,
  Path,
  PorterDuffMode,
  PorterDuffXfermode,
  RectF,
  Style,
  TileMode,
} from "@nativescript-community/ui-canvas";
import type { Canvas as NativeCanvas } from "@nativescript-community/ui-canvas";
import { Font } from "@nativescript/core";

import { ChartCanvasRecorder } from "./chart-canvas-recorder.ts";
import type {
  NativeCanvasLike,
  NativeFactories,
} from "./chart-canvas-recorder.ts";

interface CapStatics {
  readonly BUT?: Cap;
  readonly BUTT?: Cap;
}

// SAFETY: ui-canvas declares Android Cap names for both platforms, while iOS names the butt value BUT.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the iOS Cap enum has no BUTT member in the shared declarations
const capStatics = Cap as CapStatics;

const buttCap = capStatics.BUTT ?? capStatics.BUT ?? Cap.BUTT;

const createNativeFont = (font: string): Font => {
  const sizeMatch = /(?<size>\d+(?:\.\d+)?)px/u.exec(font);
  const sizeText = sizeMatch?.groups?.size;
  const size = sizeText === undefined ? 10 : Number(sizeText);
  const familyMatch = /px\s+(?<family>[^,]+)/u.exec(font);

  const family =
    familyMatch?.groups?.family?.trim().replaceAll('"', "") ?? "sans-serif";

  let nativeFont = new Font(family === "" ? "sans-serif" : family, size);

  if (/\bbold\b/u.test(font) || /\b[1-9]00\b/u.test(font)) {
    nativeFont = nativeFont.withFontWeight("bold");
  }

  if (/\bitalic\b/u.test(font)) {
    nativeFont = nativeFont.withFontStyle("italic");
  }

  return nativeFont;
};

const measureNativeText = (text: string, font: string): number => {
  const paint = new Paint();

  paint.setTypeface(createNativeFont(font));

  return paint.measureText(text);
};

const nativeFactories: NativeFactories = {
  alignCenter: Align.CENTER,
  alignLeft: Align.LEFT,
  alignRight: Align.RIGHT,
  clearXfermode: new PorterDuffXfermode(PorterDuffMode.CLEAR),
  createFont: (font) => createNativeFont(font),
  createLinearGradient: (x0, y0, x1, y1, colors, stops, tileMode) =>
    new LinearGradient(x0, y0, x1, y1, [...colors], [...stops], tileMode),
  createMatrix: (values) => {
    const matrix = new Matrix();

    matrix.setValues([...values]);

    return matrix;
  },
  createPaint: () => new Paint(),
  createPath: () => new Path(),
  createRectF: (left, top, right, bottom) =>
    new RectF(left, top, right, bottom),
  directionClockwise: Direction.CW,
  parseCap: (cap) => {
    if (cap === "round") {
      return Cap.ROUND;
    }

    if (cap === "square") {
      return Cap.SQUARE;
    }

    return buttCap;
  },
  parseJoin: (join) => {
    if (join === "bevel") {
      return Join.BEVEL;
    }

    if (join === "round") {
      return Join.ROUND;
    }

    return Join.MITER;
  },
  styleFill: Style.FILL,
  styleStroke: Style.STROKE,
  tileClamp: TileMode.CLAMP,
};

export class ChartCanvasContext extends ChartCanvasRecorder {
  constructor(onChange?: () => void) {
    super(measureNativeText, onChange);
  }

  replayNative(canvas: NativeCanvas): void {
    // SAFETY: ui-canvas Canvas implements the recorder canvas subset through its Paint and Path classes.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion, anti-slop/no-chained-type-assertions -- replay treats native objects through a structural subset
    super.replay(canvas as unknown as NativeCanvasLike, nativeFactories);
  }
}
