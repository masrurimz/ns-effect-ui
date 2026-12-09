import type {
  Align,
  Cap,
  Direction,
  Join,
  LinearGradient,
  Matrix,
  PorterDuffXfermode,
  RectF,
  Style,
  TileMode,
} from "@nativescript-community/ui-canvas";
import type { Font } from "@nativescript/core";

import { ChartCanvasGradient } from "./chart-canvas-gradient.ts";

export type CanvasLineCap = "butt" | "round" | "square";

export type CanvasLineJoin = "bevel" | "miter" | "round";

export type CanvasTextAlign = "center" | "end" | "left" | "right" | "start";

export type CanvasTextBaseline =
  | "alphabetic"
  | "bottom"
  | "central"
  | "hanging"
  | "ideographic"
  | "middle"
  | "top";

export type CanvasStyle = ChartCanvasGradient | string;

type MatrixValues = [number, number, number, number, number, number];

interface PaintState {
  fillStyle: CanvasStyle;
  font: string;
  globalAlpha: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  lineWidth: number;
  strokeStyle: CanvasStyle;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  transform: MatrixValues;
}

type PathOp =
  | {
      readonly anticlockwise: boolean;
      readonly endAngle: number;
      readonly radius: number;
      readonly startAngle: number;
      readonly type: "arc";
      readonly x: number;
      readonly y: number;
    }
  | { readonly type: "beginPath" }
  | { readonly type: "close" }
  | {
      readonly cp1x: number;
      readonly cp1y: number;
      readonly cp2x: number;
      readonly cp2y: number;
      readonly type: "cubicTo";
      readonly x: number;
      readonly y: number;
    }
  | { readonly type: "lineTo"; readonly x: number; readonly y: number }
  | { readonly type: "moveTo"; readonly x: number; readonly y: number }
  | {
      readonly cpx: number;
      readonly cpy: number;
      readonly type: "quadTo";
      readonly x: number;
      readonly y: number;
    }
  | {
      readonly height: number;
      readonly type: "rect";
      readonly width: number;
      readonly x: number;
      readonly y: number;
    };

type TransformCommand =
  | { readonly type: "restore" }
  | { readonly angle: number; readonly type: "rotate" }
  | { readonly type: "save" }
  | { readonly type: "scale"; readonly x: number; readonly y: number }
  | { readonly transform: MatrixValues; readonly type: "setTransform" }
  | { readonly type: "translate"; readonly x: number; readonly y: number };

type DrawCommand =
  | {
      readonly height: number;
      readonly type: "clearRect";
      readonly width: number;
      readonly x: number;
      readonly y: number;
    }
  | { readonly state: PaintState; readonly type: "fill" }
  | {
      readonly height: number;
      readonly state: PaintState;
      readonly type: "fillRect";
      readonly width: number;
      readonly x: number;
      readonly y: number;
    }
  | {
      readonly state: PaintState;
      readonly text: string;
      readonly type: "fillText";
      readonly x: number;
      readonly y: number;
    }
  | { readonly state: PaintState; readonly type: "stroke" }
  | {
      readonly height: number;
      readonly state: PaintState;
      readonly type: "strokeRect";
      readonly width: number;
      readonly x: number;
      readonly y: number;
    }
  | {
      readonly state: PaintState;
      readonly text: string;
      readonly type: "strokeText";
      readonly x: number;
      readonly y: number;
    };

type Command = DrawCommand | PathOp | TransformCommand;

export interface FontMetricsLike {
  readonly ascent: number;
  readonly descent: number;
}

export interface TextMetricsLike {
  readonly width: number;
}

export interface NativePaintLike {
  getFontMetrics: () => FontMetricsLike;
  measureText: (text: string) => number;
  setAlpha: (alpha: number) => void;
  setAntiAlias: (enabled: boolean) => void;
  setColor: (color: string) => void;
  setShader: (shader: LinearGradient) => void;
  setStrokeCap: (cap: Cap) => void;
  setStrokeJoin: (join: Join) => void;
  setStrokeWidth: (width: number) => void;
  setStyle: (style: Style) => void;
  setTextAlign: (align: Align) => void;
  setTypeface: (font: Font) => void;
  setXfermode?: (xfermode: PorterDuffXfermode) => void;
}

export interface NativePathLike {
  addArc: (rect: RectF, startAngle: number, sweepAngle: number) => void;
  addRect: (
    left: number,
    top: number,
    right: number,
    bottom: number,
    direction: Direction
  ) => void;
  close: () => void;
  cubicTo: (
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    x: number,
    y: number
  ) => void;
  lineTo: (x: number, y: number) => void;
  moveTo: (x: number, y: number) => void;
  quadTo: (cpx: number, cpy: number, x: number, y: number) => void;
}

export interface NativeCanvasLike {
  concat: (matrix: Matrix) => void;
  drawPath: (path: NativePathLike, paint: NativePaintLike) => void;
  drawRect: (
    left: number,
    top: number,
    right: number,
    bottom: number,
    paint: NativePaintLike
  ) => void;
  drawText: (
    text: string,
    x: number,
    y: number,
    paint: NativePaintLike
  ) => void;
  getHeight: () => number;
  getWidth: () => number;
  restore: () => void;
  rotate: (degrees: number) => void;
  save: () => number;
  scale: (sx: number, sy: number) => void;
  translate: (dx: number, dy: number) => void;
}

export interface NativeFactories {
  alignCenter: Align;
  alignLeft: Align;
  alignRight: Align;
  clearXfermode?: PorterDuffXfermode;
  createFont: (font: string) => Font;
  createLinearGradient: (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    colors: readonly string[],
    stops: readonly number[],
    tileMode: TileMode
  ) => LinearGradient;
  createMatrix: (values: readonly number[]) => Matrix;
  createPaint: () => NativePaintLike;
  createPath: () => NativePathLike;
  createRectF: (
    left: number,
    top: number,
    right: number,
    bottom: number
  ) => RectF;
  directionClockwise: Direction;
  parseCap: (cap: CanvasLineCap) => Cap;
  parseJoin: (join: CanvasLineJoin) => Join;
  styleFill: Style;
  styleStroke: Style;
  tileClamp: TileMode;
}

interface ReplayState {
  readonly canvas: NativeCanvasLike;
  current: MatrixValues;
  readonly factories: NativeFactories;
  path: NativePathLike | undefined;
  readonly transformStack: MatrixValues[];
}

const identity = (): MatrixValues => [1, 0, 0, 1, 0, 0];

const multiply = (left: MatrixValues, right: MatrixValues): MatrixValues => [
  left[0] * right[0] + left[2] * right[1],
  left[1] * right[0] + left[3] * right[1],
  left[0] * right[2] + left[2] * right[3],
  left[1] * right[2] + left[3] * right[3],
  left[0] * right[4] + left[2] * right[5] + left[4],
  left[1] * right[4] + left[3] * right[5] + left[5],
];

const invert = (matrix: MatrixValues): MatrixValues | undefined => {
  const determinant = matrix[0] * matrix[3] - matrix[1] * matrix[2];

  if (determinant === 0) {
    return undefined;
  }

  return [
    matrix[3] / determinant,
    -matrix[1] / determinant,
    -matrix[2] / determinant,
    matrix[0] / determinant,
    (matrix[2] * matrix[5] - matrix[3] * matrix[4]) / determinant,
    (matrix[1] * matrix[4] - matrix[0] * matrix[5]) / determinant,
  ];
};

const isIdentity = (matrix: MatrixValues): boolean =>
  matrix[0] === 1 &&
  matrix[1] === 0 &&
  matrix[2] === 0 &&
  matrix[3] === 1 &&
  matrix[4] === 0 &&
  matrix[5] === 0;

const cloneStyle = (style: CanvasStyle): CanvasStyle => {
  if (!(style instanceof ChartCanvasGradient)) {
    return style;
  }

  const gradient = new ChartCanvasGradient(
    style.x0,
    style.y0,
    style.x1,
    style.y1
  );

  for (const stop of style.stops) {
    gradient.addColorStop(stop.offset, stop.color);
  }

  return gradient;
};

const cloneState = (state: PaintState): PaintState => ({
  fillStyle: cloneStyle(state.fillStyle),
  font: state.font,
  globalAlpha: state.globalAlpha,
  lineCap: state.lineCap,
  lineJoin: state.lineJoin,
  lineWidth: state.lineWidth,
  strokeStyle: cloneStyle(state.strokeStyle),
  textAlign: state.textAlign,
  textBaseline: state.textBaseline,
  transform: [
    state.transform[0],
    state.transform[1],
    state.transform[2],
    state.transform[3],
    state.transform[4],
    state.transform[5],
  ],
});

const defaultState = (): PaintState => ({
  fillStyle: "#000000",
  font: "10px sans-serif",
  globalAlpha: 1,
  lineCap: "butt",
  lineJoin: "miter",
  lineWidth: 1,
  strokeStyle: "#000000",
  textAlign: "start",
  textBaseline: "alphabetic",
  transform: identity(),
});

const estimateTextWidth = (text: string, font: string): number => {
  const match = /(?<size>\d+(?:\.\d+)?)px/u.exec(font);
  const sizeText = match?.groups?.size;
  const size = sizeText === undefined ? 10 : Number(sizeText);

  return text.length * size * 0.55;
};

const toMatrixArray = (matrix: MatrixValues): readonly number[] => [
  matrix[0],
  matrix[2],
  matrix[4],
  matrix[1],
  matrix[3],
  matrix[5],
  0,
  0,
  1,
];

const nativeAlign = (
  align: CanvasTextAlign,
  factories: NativeFactories
): Align => {
  switch (align) {
    case "center": {
      return factories.alignCenter;
    }

    case "end":
    case "right": {
      return factories.alignRight;
    }

    case "left":
    case "start": {
      return factories.alignLeft;
    }

    default: {
      return factories.alignLeft;
    }
  }
};

const baselineOffset = (
  paint: NativePaintLike,
  baseline: CanvasTextBaseline
): number => {
  if (baseline === "alphabetic" || baseline === "ideographic") {
    return 0;
  }

  const metrics = paint.getFontMetrics();

  switch (baseline) {
    case "bottom": {
      return -metrics.descent;
    }

    case "central":
    case "middle": {
      return -(metrics.ascent + metrics.descent) / 2;
    }

    case "hanging": {
      return -metrics.ascent * 0.8;
    }

    case "top": {
      return -metrics.ascent;
    }

    default: {
      return 0;
    }
  }
};

const createNativePaint = (
  state: PaintState,
  factories: NativeFactories,
  stroke: boolean,
  text = false
): NativePaintLike => {
  const paint = factories.createPaint();

  paint.setAntiAlias(true);
  paint.setStyle(stroke ? factories.styleStroke : factories.styleFill);

  const style = stroke ? state.strokeStyle : state.fillStyle;

  if (style instanceof ChartCanvasGradient) {
    paint.setShader(
      factories.createLinearGradient(
        style.x0,
        style.y0,
        style.x1,
        style.y1,
        style.stops.map((stop) => stop.color),
        style.stops.map((stop) => stop.offset),
        factories.tileClamp
      )
    );
  } else {
    paint.setColor(style);
  }

  paint.setAlpha(Math.round(Math.min(1, Math.max(0, state.globalAlpha)) * 255));
  paint.setStrokeWidth(state.lineWidth);
  paint.setStrokeCap(factories.parseCap(state.lineCap));
  paint.setStrokeJoin(factories.parseJoin(state.lineJoin));

  if (text) {
    paint.setTypeface(factories.createFont(state.font));
    paint.setTextAlign(nativeAlign(state.textAlign, factories));
  }

  return paint;
};

const currentPath = (state: ReplayState): NativePathLike => {
  state.path ??= state.factories.createPath();

  return state.path;
};

const replayTransform = (
  command: TransformCommand,
  state: ReplayState
): void => {
  const { canvas, factories } = state;

  switch (command.type) {
    case "restore": {
      canvas.restore();
      state.current = state.transformStack.pop() ?? identity();
      break;
    }

    case "rotate": {
      canvas.rotate((command.angle * 180) / Math.PI);
      const cos = Math.cos(command.angle);
      const sin = Math.sin(command.angle);

      state.current = multiply(state.current, [cos, sin, -sin, cos, 0, 0]);
      break;
    }

    case "save": {
      canvas.save();
      state.transformStack.push(state.current);
      break;
    }

    case "scale": {
      canvas.scale(command.x, command.y);
      state.current = multiply(state.current, [
        command.x,
        0,
        0,
        command.y,
        0,
        0,
      ]);
      break;
    }

    case "setTransform": {
      const inverse = invert(state.current);

      const delta =
        inverse === undefined
          ? command.transform
          : multiply(inverse, command.transform);

      if (!isIdentity(delta)) {
        // oxlint-disable-next-line unicorn/prefer-spread -- canvas.concat is the native matrix concat API, not Array concat
        canvas.concat(factories.createMatrix(toMatrixArray(delta)));
      }

      state.current = command.transform;
      break;
    }

    case "translate": {
      canvas.translate(command.x, command.y);
      state.current = multiply(state.current, [
        1,
        0,
        0,
        1,
        command.x,
        command.y,
      ]);
      break;
    }

    default: {
      break;
    }
  }
};

const replayPath = (command: PathOp, state: ReplayState): void => {
  const { factories } = state;

  switch (command.type) {
    case "arc": {
      const rect = factories.createRectF(
        command.x - command.radius,
        command.y - command.radius,
        command.x + command.radius,
        command.y + command.radius
      );

      const start = (command.startAngle * 180) / Math.PI;

      const sweep =
        ((command.endAngle - command.startAngle) *
          (command.anticlockwise ? -1 : 1) *
          180) /
        Math.PI;

      currentPath(state).addArc(rect, start, sweep);
      break;
    }

    case "beginPath": {
      state.path = factories.createPath();
      break;
    }

    case "close": {
      currentPath(state).close();
      break;
    }

    case "cubicTo": {
      currentPath(state).cubicTo(
        command.cp1x,
        command.cp1y,
        command.cp2x,
        command.cp2y,
        command.x,
        command.y
      );
      break;
    }

    case "lineTo": {
      currentPath(state).lineTo(command.x, command.y);
      break;
    }

    case "moveTo": {
      currentPath(state).moveTo(command.x, command.y);
      break;
    }

    case "quadTo": {
      currentPath(state).quadTo(command.cpx, command.cpy, command.x, command.y);
      break;
    }

    case "rect": {
      currentPath(state).addRect(
        command.x,
        command.y,
        command.x + command.width,
        command.y + command.height,
        factories.directionClockwise
      );
      break;
    }

    default: {
      break;
    }
  }
};

const replayDraw = (command: DrawCommand, state: ReplayState): void => {
  const { canvas, factories } = state;

  switch (command.type) {
    case "clearRect": {
      const paint = factories.createPaint();

      paint.setStyle(factories.styleFill);
      paint.setColor("transparent");
      paint.setAlpha(0);

      if (factories.clearXfermode !== undefined) {
        paint.setXfermode?.(factories.clearXfermode);
      }

      canvas.drawRect(
        command.x,
        command.y,
        command.x + command.width,
        command.y + command.height,
        paint
      );
      break;
    }

    case "fillText": {
      const paint = createNativePaint(command.state, factories, false, true);

      canvas.drawText(
        command.text,
        command.x,
        command.y + baselineOffset(paint, command.state.textBaseline),
        paint
      );
      break;
    }

    case "fillRect": {
      canvas.drawRect(
        command.x,
        command.y,
        command.x + command.width,
        command.y + command.height,
        createNativePaint(command.state, factories, false)
      );
      break;
    }

    case "fill": {
      canvas.drawPath(
        currentPath(state),
        createNativePaint(command.state, factories, false)
      );
      break;
    }

    case "strokeText": {
      const paint = createNativePaint(command.state, factories, true, true);

      canvas.drawText(
        command.text,
        command.x,
        command.y + baselineOffset(paint, command.state.textBaseline),
        paint
      );
      break;
    }

    case "strokeRect": {
      canvas.drawRect(
        command.x,
        command.y,
        command.x + command.width,
        command.y + command.height,
        createNativePaint(command.state, factories, true)
      );
      break;
    }

    case "stroke": {
      canvas.drawPath(
        currentPath(state),
        createNativePaint(command.state, factories, true)
      );
      break;
    }

    default: {
      break;
    }
  }
};

const isTransformCommand = (command: Command): command is TransformCommand =>
  command.type === "save" ||
  command.type === "restore" ||
  command.type === "setTransform" ||
  command.type === "translate" ||
  command.type === "rotate" ||
  command.type === "scale";

const isPathCommand = (
  command: Command
): command is PathOp | { readonly type: "beginPath" } =>
  command.type === "beginPath" ||
  command.type === "arc" ||
  command.type === "close" ||
  command.type === "cubicTo" ||
  command.type === "lineTo" ||
  command.type === "moveTo" ||
  command.type === "quadTo" ||
  command.type === "rect";

export class ChartCanvasRecorder {
  backingHeight = 0;
  backingWidth = 0;

  private readonly commands: Command[] = [];
  private readonly measureTextValue:
    | ((text: string, font: string) => number)
    | undefined;
  private readonly onChange: (() => void) | undefined;
  private state: PaintState = defaultState();
  private readonly stateStack: PaintState[] = [];

  constructor(
    measureTextValue?: (text: string, font: string) => number,
    onChange?: () => void
  ) {
    this.measureTextValue = measureTextValue;
    this.onChange = onChange;
  }

  get fillStyle(): CanvasStyle {
    return this.state.fillStyle;
  }

  set fillStyle(value: CanvasStyle) {
    this.state.fillStyle = value;
    this.changed();
  }

  get strokeStyle(): CanvasStyle {
    return this.state.strokeStyle;
  }

  set strokeStyle(value: CanvasStyle) {
    this.state.strokeStyle = value;
    this.changed();
  }

  get globalAlpha(): number {
    return this.state.globalAlpha;
  }

  set globalAlpha(value: number) {
    this.state.globalAlpha = Math.min(1, Math.max(0, value));
    this.changed();
  }

  get lineWidth(): number {
    return this.state.lineWidth;
  }

  set lineWidth(value: number) {
    if (Number.isFinite(value) && value >= 0) {
      this.state.lineWidth = value;
    }

    this.changed();
  }

  get lineCap(): CanvasLineCap {
    return this.state.lineCap;
  }

  set lineCap(value: CanvasLineCap) {
    this.state.lineCap = value;
    this.changed();
  }

  get lineJoin(): CanvasLineJoin {
    return this.state.lineJoin;
  }

  set lineJoin(value: CanvasLineJoin) {
    this.state.lineJoin = value;
    this.changed();
  }

  get font(): string {
    return this.state.font;
  }

  set font(value: string) {
    this.state.font = value;
    this.changed();
  }

  get textAlign(): CanvasTextAlign {
    return this.state.textAlign;
  }

  set textAlign(value: CanvasTextAlign) {
    this.state.textAlign = value;
    this.changed();
  }

  get textBaseline(): CanvasTextBaseline {
    return this.state.textBaseline;
  }

  set textBaseline(value: CanvasTextBaseline) {
    this.state.textBaseline = value;
    this.changed();
  }

  save(): void {
    this.stateStack.push(cloneState(this.state));
    this.commands.push({ type: "save" });
    this.changed();
  }

  restore(): void {
    const previous = this.stateStack.pop();

    if (previous !== undefined) {
      this.state = previous;
    }

    this.commands.push({ type: "restore" });
    this.changed();
  }

  setTransform(
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number
  ): void {
    const transform: MatrixValues = [a, b, c, d, e, f];

    this.state.transform = transform;
    this.commands.push({ transform, type: "setTransform" });
    this.changed();
  }

  translate(x: number, y: number): void {
    this.state.transform = multiply(this.state.transform, [1, 0, 0, 1, x, y]);
    this.commands.push({ type: "translate", x, y });
    this.changed();
  }

  rotate(angle: number): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    this.state.transform = multiply(this.state.transform, [
      cos,
      sin,
      -sin,
      cos,
      0,
      0,
    ]);
    this.commands.push({ angle, type: "rotate" });
    this.changed();
  }

  scale(x: number, y: number): void {
    this.state.transform = multiply(this.state.transform, [x, 0, 0, y, 0, 0]);
    this.commands.push({ type: "scale", x, y });
    this.changed();
  }

  clearRect(x: number, y: number, width: number, height: number): void {
    this.commands.push({ height, type: "clearRect", width, x, y });
    this.changed();
  }

  fillRect(x: number, y: number, width: number, height: number): void {
    this.commands.push({
      height,
      state: cloneState(this.state),
      type: "fillRect",
      width,
      x,
      y,
    });
    this.changed();
  }

  strokeRect(x: number, y: number, width: number, height: number): void {
    this.commands.push({
      height,
      state: cloneState(this.state),
      type: "strokeRect",
      width,
      x,
      y,
    });
    this.changed();
  }

  beginPath(): void {
    this.commands.push({ type: "beginPath" });
    this.changed();
  }

  moveTo(x: number, y: number): void {
    this.commands.push({ type: "moveTo", x, y });
    this.changed();
  }

  lineTo(x: number, y: number): void {
    this.commands.push({ type: "lineTo", x, y });
    this.changed();
  }

  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void {
    this.commands.push({ cpx, cpy, type: "quadTo", x, y });
    this.changed();
  }

  bezierCurveTo(
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    x: number,
    y: number
  ): void {
    this.commands.push({ cp1x, cp1y, cp2x, cp2y, type: "cubicTo", x, y });
    this.changed();
  }

  closePath(): void {
    this.commands.push({ type: "close" });
    this.changed();
  }

  rect(x: number, y: number, width: number, height: number): void {
    this.commands.push({ height, type: "rect", width, x, y });
    this.changed();
  }

  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    anticlockwise = false
  ): void {
    this.commands.push({
      anticlockwise,
      endAngle,
      radius,
      startAngle,
      type: "arc",
      x,
      y,
    });
    this.changed();
  }

  fill(): void {
    this.commands.push({ state: cloneState(this.state), type: "fill" });
    this.changed();
  }

  stroke(): void {
    this.commands.push({ state: cloneState(this.state), type: "stroke" });
    this.changed();
  }

  fillText(text: string, x: number, y: number): void {
    this.commands.push({
      state: cloneState(this.state),
      text,
      type: "fillText",
      x,
      y,
    });
    this.changed();
  }

  strokeText(text: string, x: number, y: number): void {
    this.commands.push({
      state: cloneState(this.state),
      text,
      type: "strokeText",
      x,
      y,
    });
    this.changed();
  }

  measureText(text: string): TextMetricsLike {
    const width =
      this.measureTextValue?.(text, this.state.font) ??
      estimateTextWidth(text, this.state.font);

    return { width };
  }

  createLinearGradient(
    x0: number,
    y0: number,
    x1: number,
    y1: number
  ): ChartCanvasGradient {
    this.changed();

    return new ChartCanvasGradient(x0, y0, x1, y1);
  }

  setBackingSize(width: number, height: number): void {
    this.backingWidth = width;
    this.backingHeight = height;
    this.changed();
  }

  replay(
    canvas: NativeCanvasLike,
    factories: NativeFactories,
    targetSize?: { readonly height: number; readonly width: number }
  ): void {
    const targetWidth = targetSize?.width ?? canvas.getWidth();
    const targetHeight = targetSize?.height ?? canvas.getHeight();

    const scaleX =
      this.backingWidth > 0 && targetWidth > 0
        ? targetWidth / this.backingWidth
        : 1;

    const scaleY =
      this.backingHeight > 0 && targetHeight > 0
        ? targetHeight / this.backingHeight
        : 1;

    const state: ReplayState = {
      canvas,
      current: identity(),
      factories,
      path: undefined,
      transformStack: [],
    };

    canvas.save();

    try {
      if (scaleX !== 1 || scaleY !== 1) {
        canvas.scale(scaleX, scaleY);
      }

      for (const command of this.commands) {
        if (isTransformCommand(command)) {
          replayTransform(command, state);
        } else if (isPathCommand(command)) {
          replayPath(command, state);
        } else {
          replayDraw(command, state);
        }
      }
    } finally {
      canvas.restore();
    }
  }

  private changed(): void {
    this.onChange?.();
  }
}
