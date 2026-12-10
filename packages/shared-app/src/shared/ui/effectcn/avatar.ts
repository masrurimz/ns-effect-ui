import type { Component } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { Avatar } from "effect/ui/kit";

import { cn } from "./cn.ts";

type AvatarParts = Component.Headless.Parts<typeof Avatar>;

const sizes = {
  lg: "size-12 text-base",
  md: "size-10 text-sm",
  sm: "size-8 text-xs",
  xl: "size-16 text-xl",
  xs: "size-6 text-[10px]",
} as const;

const corners = {
  circle: "rounded-full",
  rounded: "rounded-md",
  square: "rounded-none",
} as const;

const variants = {
  brand:
    "bg-brand-soft text-brand-soft-foreground [&>[data-slot=fallback]]:border-transparent",
  default: "bg-muted text-muted-foreground",
} as const;

const statuses = {
  away: "bg-warning",
  offline: "bg-muted-foreground",
  online: "bg-success",
} as const;

export type AvatarSize = keyof typeof sizes;

export type AvatarCorner = keyof typeof corners;

export type AvatarVariant = keyof typeof variants;

export type AvatarStatusValue = keyof typeof statuses;

interface ClassOption {
  readonly class?: string | undefined;
}

export const avatarVariants = (
  options: ClassOption & {
    readonly size?: AvatarSize | undefined;
    readonly corner?: AvatarCorner | undefined;
    readonly variant?: AvatarVariant | undefined;
  } = {}
): string =>
  cn(
    "relative inline-flex shrink-0 align-middle leading-none font-medium select-none",
    sizes[options.size ?? "md"],
    corners[options.corner ?? "circle"],
    variants[options.variant ?? "default"],
    options.class
  );

const fallbackClass =
  "flex size-full items-center justify-center rounded-[inherit] border [&_svg]:size-[55%]";

export const AvatarRoot = <Msg>(
  h: Html.H<Msg>,
  avatar: AvatarParts,
  options: Parameters<typeof avatarVariants>[0] = {}
) => avatar.root(h.span.class(avatarVariants(options)));

export const AvatarImage = <Msg>(
  h: Html.H<Msg>,
  avatar: AvatarParts,
  options: ClassOption & { readonly alt: string }
) =>
  avatar.image(
    h.img
      .class(
        cn("block size-full rounded-[inherit] object-cover", options.class)
      )
      .attr("alt", options.alt)
  );

export const AvatarFallback = <Msg>(
  h: Html.H<Msg>,
  avatar: AvatarParts,
  options: ClassOption = {}
) =>
  avatar.fallback(
    h.span.class(cn(fallbackClass, options.class)).attr("data-slot", "fallback")
  );

export const AvatarCount = <Msg>(
  h: Html.H<Msg>,
  options: Parameters<typeof avatarVariants>[0] & { readonly count: number }
) =>
  h.span.class(avatarVariants(options)).children(
    h.span
      .class(fallbackClass)
      .attrs({ "aria-label": `${options.count} more`, "data-slot": "fallback" })
      .children(`+${options.count}`)
  );

export const AvatarStatus = <Msg>(
  h: Html.H<Msg>,
  options: ClassOption & { readonly status: AvatarStatusValue }
) =>
  h.span
    .class(
      cn(
        "ring-background absolute right-0 bottom-0 size-[28%] min-h-2 min-w-2 rounded-full ring-2",
        statuses[options.status],
        options.class
      )
    )
    .attrs({ "aria-label": options.status, role: "img" });

export const AvatarGroup = <Msg>(h: Html.H<Msg>, options: ClassOption = {}) =>
  h.div.class(
    cn(
      "*:ring-background flex items-center *:ring-2 [&>*+*]:-ml-2.5",
      options.class
    )
  );
