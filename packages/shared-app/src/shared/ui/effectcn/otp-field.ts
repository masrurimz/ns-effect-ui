import type { Component } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { InputElement, OTPField } from "effect/ui/kit";

import { cn } from "./cn.ts";

export type OTPFieldParts = Component.Headless.Parts<typeof OTPField>;

interface ClassOption {
  readonly class?: string | undefined;
}

const sizes = {
  default: "h-10 w-9 text-base",
  lg: "h-12 w-11 text-lg",
} as const;

export type OTPFieldSize = keyof typeof sizes;

export const OTPFieldRoot = <Msg>(
  h: Html.H<Msg>,
  otpField: OTPFieldParts,
  options: ClassOption & {
    readonly element?: ReturnType<Html.H<Msg>["div"]["attr"]> | undefined;
  } = {}
) =>
  otpField.root(
    (options.element ?? h.div).class(
      cn("flex items-center gap-2", options.class)
    )
  );

export const OTPFieldGroup = <Msg>(h: Html.H<Msg>, options: ClassOption = {}) =>
  h.div.class(cn("flex items-center gap-2", options.class));

export const OTPFieldInput = <Msg>(
  h: Html.H<Msg>,
  otpField: OTPFieldParts,
  options: ClassOption & {
    readonly index: number;
    readonly size?: OTPFieldSize | undefined;
    readonly element?: InputElement<Msg> | undefined;
  }
) =>
  otpField.input({
    element: (options.element ?? h.input).class(
      cn(
        "border-input bg-background text-foreground caret-brand rounded-md border p-0 text-center font-medium tabular-nums shadow-sm outline-none",
        "focus:border-ring focus:ring-ring/20 transition-[border-color,box-shadow] duration-150 focus:ring-3",
        "aria-invalid:border-destructive aria-invalid:focus:ring-destructive/20",
        "data-[readonly]:bg-muted data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
        sizes[options.size ?? "default"],
        options.class
      )
    ),
    index: options.index,
  });

export const OTPFieldSeparator = <Msg>(
  h: Html.H<Msg>,
  options: ClassOption = {}
) =>
  h.span
    .class(cn("bg-input h-0.5 w-3 rounded-full", options.class))
    .attr("aria-hidden", "true");
