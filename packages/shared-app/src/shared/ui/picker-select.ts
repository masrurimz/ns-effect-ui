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
) =>
  Select(h, {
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

      const popupNode =
        options.surface === "sheet"
          ? h.dialog
              .attr("data-presentation", "sheet")
              .modal(options.open)
              .class("w-full max-w-md rounded-t-2xl bg-popover p-2")
              .children(positioned)
          : positioned;

      return h.div
        .class("flex flex-col")
        .children(
          SelectLabel(h, select).children(options.label),
          h.div
            .on("click", options.onOpenChange(true))
            .children(
              SelectTrigger(h, select).children(
                SelectValue(h, select),
                SelectIcon(h, select)
              )
            ),
          popupNode
        );
    },
  });
