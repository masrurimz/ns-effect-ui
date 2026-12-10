export type PickerSurfaceKind = "inline" | "popover" | "sheet";

export interface PickerSurfaceInput {
  readonly host: "device" | "web";
  readonly overlayOpen: boolean;
  readonly pointer: "coarse" | "fine";
  readonly width: number;
}

export const pickerSurface = (input: PickerSurfaceInput): PickerSurfaceKind => {
  if (input.overlayOpen) {
    return "inline";
  }

  if (
    input.host === "device" ||
    input.width < 768 ||
    input.pointer === "coarse"
  ) {
    return "sheet";
  }

  return "popover";
};
