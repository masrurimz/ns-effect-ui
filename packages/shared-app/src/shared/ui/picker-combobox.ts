import type { Html } from "effect/ui/html";
import { Combobox } from "effect/ui/kit";

import {
  ComboboxButton,
  ComboboxClear,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxInputGroup,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxLabel,
  ComboboxList,
  ComboboxPopup,
  ComboboxPositioner,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "./effectcn/index.ts";
import type { PickerSurfaceKind } from "./picker-surface.ts";

export interface PickerComboboxItem {
  readonly disabled?: boolean | undefined;
  readonly label: string;
  readonly value: string;
}

export interface PickerComboboxOptions<Msg> {
  readonly id?: string | undefined;
  readonly items: readonly PickerComboboxItem[];
  readonly label: string;
  readonly onInputValue: (value: string) => Msg;
  readonly onOpenChange: (open: boolean) => Msg;
  readonly onPicked: (value: string) => Msg;
  readonly onSettled?: (() => Msg) | undefined;
  readonly open: boolean;
  readonly placeholder?: string | undefined;
  readonly surface: PickerSurfaceKind;
  readonly text: string;
  readonly value: string | null;
}

const ignoreHighlight = (): undefined => undefined;

export const PickerCombobox = <Msg>(
  h: Html.H<Msg>,
  options: PickerComboboxOptions<Msg>
) =>
  Combobox(h, {
    onEmit: {
      Highlighted: ignoreHighlight,
      Picked: ({ value }) => options.onPicked(String(value)),
      RequestedClose: () => options.onOpenChange(false),
      RequestedInputValue: ({ inputValue }) => options.onInputValue(inputValue),
      RequestedOpen: () => options.onOpenChange(true),
      Settled: () => options.onSettled?.(),
    },
    props: {
      id: options.id,
      inputInPopup: options.surface === "sheet",
      inputValue: options.text,
      items: options.items,
      open: options.open,
      placeholder: options.placeholder,
      topLayer: options.surface === "popover",
      value: options.value,
    },
    view: (combobox) => {
      const list = ComboboxList(h, combobox).children(
        combobox.items.map((item) =>
          h.div
            .on("click", options.onPicked(item.value))
            .children(
              ComboboxItem(h, combobox, { value: item.value }).children(
                item.label,
                ComboboxItemIndicator(h, combobox, { value: item.value })
              )
            )
        )
      );

      const popup =
        options.surface === "sheet"
          ? ComboboxPopup(h, combobox).children(
              ComboboxSearchInput(h, combobox, {
                placeholder: options.placeholder,
              }),
              ComboboxEmpty(h, combobox).children("No matching tag"),
              list
            )
          : ComboboxPopup(h, combobox).children(
              ComboboxEmpty(h, combobox).children("No matching tag"),
              list
            );

      const positioned = ComboboxPositioner(h, combobox).children(popup);

      const popupNode =
        options.surface === "sheet"
          ? h.dialog
              .attr("data-presentation", "sheet")
              .modal(options.open)
              .class("w-full max-w-md rounded-t-2xl bg-popover p-2")
              .children(positioned)
          : positioned;

      const control =
        options.surface === "sheet"
          ? ComboboxButton(h, combobox, {
              class: "h-11 w-full rounded-xl px-3 text-sm",
            })
          : ComboboxInputGroup(h, combobox, {
              class: "w-full min-h-11 rounded-xl",
            }).children(
              ComboboxInput(h, combobox, { class: "h-10 px-3 text-sm" }),
              ComboboxClear(h, combobox),
              ComboboxTrigger(h, combobox)
            );

      return h.div
        .class("flex flex-col")
        .children(
          ComboboxLabel(h, combobox).children(options.label),
          h.div.on("click", options.onOpenChange(true)).children(control),
          popupNode
        );
    },
  });
