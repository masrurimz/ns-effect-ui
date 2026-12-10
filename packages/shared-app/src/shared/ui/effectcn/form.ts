import type { Component } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { Form } from "effect/ui/kit";

import { cn } from "./cn.ts";

export type FormParts = Component.Headless.Parts<typeof Form>;

interface ClassOption {
  readonly class?: string | undefined;
}

export const FormRoot = <Msg>(
  h: Html.H<Msg>,
  form: FormParts,
  options: ClassOption = {}
) =>
  form.root(
    h.form.class(cn("flex w-full max-w-90 flex-col gap-4", options.class))
  );

export const FormActions = <Msg>(h: Html.H<Msg>, options: ClassOption = {}) =>
  h.div.class(cn("flex items-center gap-3 pt-1", options.class));

export const FormStatus = <Msg>(h: Html.H<Msg>, options: ClassOption = {}) =>
  h.span
    .class(cn("text-muted-foreground text-xs", options.class))
    .attr("role", "status");
