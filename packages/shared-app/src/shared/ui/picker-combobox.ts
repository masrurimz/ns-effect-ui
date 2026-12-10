import type { Html } from "effect/ui/html";
import { Combobox } from "effect/ui/kit";

import {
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
) => {
  if (options.surface === "sheet") {
    const query = options.text.trim().toLowerCase();
    const visible =
      query === ""
        ? options.items
        : options.items.filter((item) =>
            item.label.toLowerCase().includes(query)
          );

    const trigger = h.button
      .attr("type", "button")
      .class(
        "border-input bg-background inline-flex h-11 w-full items-center justify-between gap-2 rounded-md border px-3 text-start text-sm text-foreground shadow-sm"
      )
      .on("click", options.onOpenChange(true))
      .children(
        options.text !== "" ? options.text : (options.placeholder ?? "")
      );
    const search = h.input
      .attr("placeholder", options.placeholder ?? "")
      .class(
        "mb-1 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
      )
      .value(options.text)
      .on("input", ({ value }) => options.onInputValue(value));
    const done = h.button
      .attr("type", "button")
      .class(
        "mt-1 rounded-lg px-3 py-3 text-left text-sm font-semibold hover:bg-accent"
      )
      .on("click", options.onOpenChange(false))
      .children("Done");
    const sheet = h.dialog
      .attr("data-presentation", "sheet")
      .modal(options.open)
      .class(
        "ep-sheet w-full max-w-md rounded-t-2xl bg-popover p-2 text-popover-foreground"
      )
      .on("cancel", options.onOpenChange(false))
      .children(
        h.div.class("flex flex-col gap-1").children(
          options.id === undefined ? search : search.id(`${options.id}-search`),
          ...(visible.length === 0
            ? [
                h.p
                  .class("px-3 py-2 text-sm text-muted-foreground")
                  .children("No matching tag"),
              ]
            : visible.map((item) => {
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
                ).children(item.label);
              })),
          options.id === undefined ? done : done.id(`${options.id}-done`)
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

  return Combobox(h, {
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
      inputInPopup: false,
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
          ComboboxItem(h, combobox, { value: item.value }).children(
            item.label,
            ComboboxItemIndicator(h, combobox, { value: item.value })
          )
        )
      );

      const popup = ComboboxPopup(h, combobox).children(
        ComboboxEmpty(h, combobox).children("No matching tag"),
        list
      );

      const positioned = ComboboxPositioner(h, combobox).children(popup);

      const control = ComboboxInputGroup(h, combobox, {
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
          control,
          positioned
        );
    },
  });
};
