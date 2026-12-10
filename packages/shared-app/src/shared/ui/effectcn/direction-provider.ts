import type { Component } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { DirectionProvider } from "effect/ui/kit";

import { cn } from "./cn.ts";

export type DirectionProviderParts = Component.Headless.Parts<
  typeof DirectionProvider
>;

export const DirectionRegion = <Msg>(
  h: Html.H<Msg>,
  directionProvider: DirectionProviderParts,
  options: { readonly class?: string | undefined } = {}
) =>
  h.div
    .class(cn("text-start", options.class))
    .attr("dir", directionProvider.direction);
