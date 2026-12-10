import type { Html } from "effect/ui/html";
import { Select } from "effect/ui/kit";

import {
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectLabel,
  SelectList,
  SelectPositioner,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "./effectcn/index.ts";
import type { PickerSurfaceKind } from "./picker-surface.ts";

export interface PickerSelectItem {
  readonly disabled?: boolean | undefined;
  readonly label: string;
  readonly value: string;
}

export interface PickerSelectOptions<Msg> {
  readonly id?: string | undefined;
  readonly items: readonly PickerSelectItem[];
  readonly label: string;
  readonly name?: string | undefined;
  readonly onOpenChange: (open: boolean) => Msg;
  readonly onPicked: (value: string) => Msg;
  readonly onSettled?: (() => Msg) | undefined;
  readonly open: boolean;
  readonly placeholder?: string | undefined;
  readonly surface: PickerSurfaceKind;
  readonly value: string;
}

export const PickerSelect = <Msg>(
  h: Html.H<Msg>,
  options: PickerSelectOptions<Msg>
) => {
  if (options.surface === "sheet") {
    const current = options.items.find((item) => item.value === options.value);

    const trigger = h.button
      .attr("type", "button")
      .class(
        "border-input bg-background inline-flex h-11 w-full items-center justify-between gap-2 rounded-md border px-3 text-start text-sm text-foreground shadow-sm"
      )
      .on("click", options.onOpenChange(true))
      .children(current?.label ?? options.placeholder ?? "");

    const sheet = h.dialog
      .attr("data-presentation", "sheet")
      .modal(options.open)
      .class(
        "ep-sheet w-full max-w-md rounded-t-2xl bg-popover p-2 text-popover-foreground"
      )
      .on("cancel", options.onOpenChange(false))
      .children(
        h.div.class("flex flex-col gap-1").children(
          options.items.map((item) => {
            const row = h.button
              .attr("type", "button")
              .class(
                item.disabled === true
                  ? "rounded-lg px-3 py-3 text-left text-sm opacity-50"
                  : "rounded-lg px-3 py-3 text-left text-sm hover:bg-accent"
              );

            const picked =
              item.disabled === true
                ? row
                : row.on("click", options.onPicked(item.value));

            return (
              options.id === undefined
                ? picked
                : picked.id(`${options.id}-option-${item.value}`)
            ).children(
              item.value === options.value ? `${item.label} ✓` : item.label
            );
          })
        )
      );

    return h.div
      .class("flex flex-col")
      .children(
        h.label
          .class("mb-1.5 cursor-default text-[13px] leading-snug font-medium")
          .children(options.label),
        options.id === undefined ? trigger : trigger.id(options.id),
        sheet
      );
  }

  return Select(h, {
    onEmit: {
      Picked: ({ value }) => options.onPicked(String(value)),
      RequestedClose: () => options.onOpenChange(false),
      RequestedOpen: () => options.onOpenChange(true),
      Settled: () => options.onSettled?.(),
    },
    props: {
      id: options.id,
      items: options.items,
      name: options.name,
      open: options.open,
      placeholder: options.placeholder,
      topLayer: options.surface === "popover",
      value: options.value,
    },
    view: (select) => {
      const popup = SelectPopup(h, select).children(
        SelectList(h, select).children(
          options.items.map((item) =>
            SelectItem(h, select, { value: item.value }).children(
              SelectItemText(h, select).children(item.label),
              SelectItemIndicator(h, select, { value: item.value })
            )
          )
        )
      );

      const positioned = SelectPositioner(h, select).children(popup);

      return h.div
        .class("flex flex-col")
        .children(
          SelectLabel(h, select).children(options.label),
          SelectTrigger(h, select).children(
            SelectValue(h, select),
            SelectIcon(h, select)
          ),
          positioned
        );
    },
  });
};
