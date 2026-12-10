import { describe, expect, it } from "@effect/vitest";

import { pickerSurface } from "./picker-surface.ts";

describe("pickerSurface", () => {
  it("unfolds inline inside an open dialog on every host", () => {
    expect(
      pickerSurface({
        host: "device",
        insideDialog: true,
        pointer: "coarse",
        width: 390,
      })
    ).toBe("inline");
    expect(
      pickerSurface({
        host: "web",
        insideDialog: true,
        pointer: "fine",
        width: 1440,
      })
    ).toBe("inline");
  });

  it("uses a sheet on device hosts and coarse pointers", () => {
    expect(
      pickerSurface({
        host: "device",
        insideDialog: false,
        pointer: "fine",
        width: 1440,
      })
    ).toBe("sheet");
    expect(
      pickerSurface({
        host: "web",
        insideDialog: false,
        pointer: "coarse",
        width: 1440,
      })
    ).toBe("sheet");
  });

  it("uses a sheet below the small width and a popover above it on web", () => {
    expect(
      pickerSurface({
        host: "web",
        insideDialog: false,
        pointer: "fine",
        width: 767,
      })
    ).toBe("sheet");
    expect(
      pickerSurface({
        host: "web",
        insideDialog: false,
        pointer: "fine",
        width: 768,
      })
    ).toBe("popover");
  });
});
