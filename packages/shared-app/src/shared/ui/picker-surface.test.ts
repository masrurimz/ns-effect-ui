import { describe, expect, it } from "@effect/vitest";

import { isCompact, pickerSurface } from "./picker-surface.ts";

describe("pickerSurface", () => {
  it("unfolds inline when an overlay is already open, on every host", () => {
    expect(
      pickerSurface({
        host: "device",
        overlayOpen: true,
        pointer: "coarse",
        width: 390,
      })
    ).toBe("inline");
    expect(
      pickerSurface({
        host: "web",
        overlayOpen: true,
        pointer: "fine",
        width: 1440,
      })
    ).toBe("inline");
  });

  it("uses a sheet on device hosts and coarse pointers", () => {
    expect(
      pickerSurface({
        host: "device",
        overlayOpen: false,
        pointer: "fine",
        width: 1440,
      })
    ).toBe("sheet");
    expect(
      pickerSurface({
        host: "web",
        overlayOpen: false,
        pointer: "coarse",
        width: 1440,
      })
    ).toBe("sheet");
  });

  it("uses a sheet below the small width and a popover above it on web", () => {
    expect(
      pickerSurface({
        host: "web",
        overlayOpen: false,
        pointer: "fine",
        width: 767,
      })
    ).toBe("sheet");
    expect(
      pickerSurface({
        host: "web",
        overlayOpen: false,
        pointer: "fine",
        width: 768,
      })
    ).toBe("popover");
  });

  it("is compact on device hosts, below 768, and coarse pointers at any width", () => {
    expect(isCompact({ host: "device", pointer: "fine", width: 1440 })).toBe(
      true
    );
    expect(isCompact({ host: "web", pointer: "fine", width: 767 })).toBe(true);
    expect(isCompact({ host: "web", pointer: "coarse", width: 1024 })).toBe(
      true
    );
    expect(isCompact({ host: "web", pointer: "fine", width: 768 })).toBe(false);
    expect(isCompact({ host: "web", pointer: "fine", width: 1440 })).toBe(
      false
    );
  });

  it("gives a coarse 1024 tablet the page composer surface", () => {
    expect(
      pickerSurface({
        host: "web",
        overlayOpen: false,
        pointer: "coarse",
        width: 1024,
      })
    ).toBe("sheet");
  });
});
