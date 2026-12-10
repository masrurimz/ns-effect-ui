import { Component, Mount } from "effect/ui";
import type { Html } from "effect/ui/html";
import { VirtualKeyboard } from "effect/ui/kit";

import { cn } from "./cn.ts";

interface Options<Msg> {
  readonly class?: string | undefined;

  readonly onBand?: ((band: VirtualKeyboard.Band | null) => Msg) | undefined;
}

const track = <Msg>(options: Options<Msg>) =>
  VirtualKeyboard.TrackKeyboard().pipe(
    Mount.map((band) =>
      options.onBand === undefined ? Component.noop : options.onBand(band)
    )
  );

export const KeyboardBar = <Msg>(h: Html.H<Msg>, options: Options<Msg> = {}) =>
  h.div
    .class(
      cn(
        "bg-background fixed inset-x-0 bottom-[var(--keyboard-inset,0px)] z-40 flex items-center gap-2 border-t px-3 py-2.5",
        "shadow-float pb-[max(0.625rem,env(safe-area-inset-bottom))] transition-[bottom] duration-150",
        options.class
      )
    )
    .onMount(track(options));

export const KeyboardInset = <Msg>(
  h: Html.H<Msg>,
  options: Options<Msg> = {}
) =>
  h.div
    .class(
      cn(
        "pb-[var(--keyboard-inset,0px)] transition-[padding] duration-150",
        options.class
      )
    )
    .onMount(track(options));
