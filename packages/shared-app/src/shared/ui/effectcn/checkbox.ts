import type { Component } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { Checkbox } from "effect/ui/kit";

import { cn } from "./cn.ts";

type CheckboxParts = Component.Headless.Parts<typeof Checkbox>;

interface ClassOption {
  readonly class?: string | undefined;
}

export const CheckboxRoot = <Msg>(
  h: Html.H<Msg>,
  checkbox: CheckboxParts,
  options: ClassOption = {}
) =>
  checkbox.root(
    h.button.class(
      cn(
        "border-input bg-background inline-grid size-4 shrink-0 place-items-center rounded-xs border p-0 " +
          "text-brand-foreground hover:border-muted-foreground shadow-sm transition-colors duration-150 " +
          "data-[checked]:border-brand data-[checked]:bg-brand " +
          "data-[indeterminate]:border-brand data-[indeterminate]:bg-brand " +
          "data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 data-[readonly]:cursor-default",
        options.class
      )
    )
  );

export const CheckboxIndicator = <Msg>(
  h: Html.H<Msg>,
  checkbox: CheckboxParts,
  options: ClassOption = {}
) =>
  checkbox.indicator(
    h.span.class(
      cn(
        "-mt-0.5 h-[5px] w-[9px] -rotate-45 border-b-[1.5px] border-l-[1.5px] border-current " +
          "data-[unchecked]:hidden " +
          "data-[indeterminate]:mt-0 data-[indeterminate]:h-0 data-[indeterminate]:w-2 " +
          "data-[indeterminate]:rotate-0 data-[indeterminate]:border-l-0",
        options.class
      )
    )
  );

export const CheckboxLabel = <Msg>(h: Html.H<Msg>, options: ClassOption = {}) =>
  h.label.class(
    cn(
      "inline-flex cursor-pointer items-center gap-2 text-[13px] leading-4 font-medium select-none " +
        "has-[[data-disabled]]:text-muted-foreground has-[[data-disabled]]:cursor-not-allowed",
      options.class
    )
  );
