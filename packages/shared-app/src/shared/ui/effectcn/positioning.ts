import { Mount } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Positioning } from "effect/ui/kit";

import { cn } from "./cn.ts";

interface ClassOption {
  readonly class?: string | undefined;
}

export const Positioner = <Msg>(
  h: Html.H<Msg>,
  options: ClassOption & {
    readonly args: Positioning.TrackPositionArgs;
    readonly open: boolean;

    readonly placement: Positioning.Placement | null;
    readonly onPlacement: (placement: Positioning.Placement) => Msg;

    readonly popover?: "manual" | "auto" | undefined;
  }
) => {
  const { args, open, placement } = options;

  const element = h.div
    .class(
      cn(
        "z-50 w-max max-w-[var(--available-width)] data-[anchor-hidden]:invisible",
        options.class
      )
    )
    .attrs({
      "data-align": placement?.align ?? args.options.align,
      "data-anchor-hidden": placement?.anchorHidden === true ? "" : undefined,
      "data-side": placement?.side ?? args.options.side,
      hidden: args.topLayer === false && !open ? "" : undefined,
      style: Positioning.positionerStyle(args.positionMethod),
    });

  const layered =
    args.topLayer === false
      ? element
      : element.popover(options.popover ?? "manual", open);

  return open
    ? layered.onMount(
        Positioning.TrackPosition(args).pipe(Mount.map(options.onPlacement))
      )
    : layered;
};

const sizes = {
  default: "p-3.5",
  sm: "px-2.5 py-1.5 text-xs",
} as const;

export const PositionerPopup = <Msg>(
  h: Html.H<Msg>,
  options: ClassOption & { readonly size?: keyof typeof sizes | undefined } = {}
) =>
  h.div.class(
    cn(
      "bg-popover text-foreground shadow-float relative origin-[var(--transform-origin)] rounded-lg border text-[13px]",
      "transition-[opacity,scale] duration-150 starting:scale-95 starting:opacity-0",
      sizes[options.size ?? "default"],
      options.class
    )
  );

const arrowSides: Record<Positioning.Side, string> = {
  bottom: "-top-[5px] border-r-0 border-b-0",
  "inline-end": "-start-[5px] border-t-0 border-e-0 rtl:-rotate-45",
  "inline-start": "-end-[5px] border-b-0 border-s-0 rtl:-rotate-45",
  left: "-right-[5px] border-b-0 border-l-0",
  right: "-left-[5px] border-t-0 border-r-0",
  top: "-bottom-[5px] border-t-0 border-l-0",
};

export const PositionerArrow = <Msg>(
  h: Html.H<Msg>,
  options: ClassOption & {
    readonly id: string;
    readonly side: Positioning.Side;
    readonly uncentered?: boolean | undefined;
  }
) =>
  h.span
    .id(options.id)
    .class(
      cn(
        "bg-popover size-2.5 rotate-45 border data-[uncentered]:opacity-0",
        arrowSides[options.side],
        options.class
      )
    )
    .attrs({
      "aria-hidden": "true",
      "data-side": options.side,
      "data-uncentered": options.uncentered === true ? "" : undefined,
      style: Positioning.arrowStyle(options.side),
    });
