import type { ChartTone } from "./chart-config.ts";

export type ChartColorScheme = "light" | "dark";

export interface ChartPalette {
  readonly axis: string;
  readonly grid: string;
  readonly series: Readonly<Record<ChartTone, string>>;
  readonly text: string;
}

const lightPalette: ChartPalette = {
  axis: "#646464",
  grid: "#e0e0e0",
  series: {
    "chart-1": "#0090ff",
    "chart-2": "#30a46c",
    "chart-3": "#ab6400",
    "chart-4": "#e93d82",
    "chart-5": "#171717",
  },
  text: "#646464",
};

const darkPalette: ChartPalette = {
  axis: "#b4b4b4",
  grid: "#313131",
  series: {
    "chart-1": "#3b9eff",
    "chart-2": "#33b074",
    "chart-3": "#ffca16",
    "chart-4": "#ee518a",
    "chart-5": "#e5e5e5",
  },
  text: "#b4b4b4",
};

export const chartPalette = (scheme: ChartColorScheme): ChartPalette =>
  scheme === "dark" ? darkPalette : lightPalette;

export const withAlpha = (hex: string, alpha: number): string => {
  const value = Number.parseInt(hex.slice(1), 16);

  const red = Math.floor(value / 65_536) % 256;

  const green = Math.floor(value / 256) % 256;

  const blue = value % 256;

  return `rgba(${red},${green},${blue},${alpha})`;
};
