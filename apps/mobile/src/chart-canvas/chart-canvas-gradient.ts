export interface GradientStop {
  readonly color: string;
  readonly offset: number;
}

export class ChartCanvasGradient {
  readonly stops: GradientStop[] = [];

  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;

  constructor(x0: number, y0: number, x1: number, y1: number) {
    this.x0 = x0;
    this.y0 = y0;
    this.x1 = x1;
    this.y1 = y1;
  }

  addColorStop(offset: number, color: string): void {
    this.stops.push({ color, offset });
  }
}
