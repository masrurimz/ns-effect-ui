export type PickerSurfaceKind = "inline" | "popover" | "sheet";

export interface PickerCompactInput {
  readonly host: "device" | "web";
  readonly pointer: "coarse" | "fine";
  readonly width: number;
}

export interface PickerSurfaceInput extends PickerCompactInput {
  readonly overlayOpen: boolean;
}

export const isCompact = (input: PickerCompactInput): boolean =>
  input.host === "device" || input.width < 768 || input.pointer === "coarse";

export const pickerSurface = (input: PickerSurfaceInput): PickerSurfaceKind => {
  if (input.overlayOpen) {
    return "inline";
  }

  return isCompact(input) ? "sheet" : "popover";
};
