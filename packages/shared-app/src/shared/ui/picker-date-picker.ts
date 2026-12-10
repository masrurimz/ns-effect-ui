import type { DateTime } from "effect";
import type { Html } from "effect/ui/html";
import { DatePicker } from "effect/ui/kit";

import {
  DatePickerCalendar,
  DatePickerControl,
  DatePickerInput,
  DatePickerPopup,
  DatePickerTrigger,
} from "./effectcn/index.ts";
import type { PickerSurfaceKind } from "./picker-surface.ts";

export interface PickerDatePickerOptions<Msg> {
  readonly label: string;
  readonly locale?: string | undefined;
  readonly month: DateTime.Utc;
  readonly onMonthChange: (month: DateTime.Utc) => Msg;
  readonly onOpenChange: (open: boolean) => Msg;
  readonly onPicked: (date: DateTime.Utc | null) => Msg;
  readonly open: boolean;
  readonly surface: PickerSurfaceKind;
  readonly today: DateTime.Utc;
  readonly value: DateTime.Utc | null;
}

export const PickerDatePicker = <Msg>(
  h: Html.H<Msg>,
  options: PickerDatePickerOptions<Msg>
) =>
  DatePicker(h, {
    onEmit: {
      Picked: ({ date }) => options.onPicked(date),
      RequestedClose: () => options.onOpenChange(false),
      RequestedMonth: ({ month }) => options.onMonthChange(month),
      RequestedOpen: () => options.onOpenChange(true),
    },
    props: {
      locale: options.locale,
      month: options.month,
      open: options.open,
      today: options.today,
      topLayer: options.surface === "popover",
      value: options.value,
    },
    view: (datePicker) => {
      const calendar = DatePickerCalendar(h, datePicker);

      const popup = datePicker
        .popup(
          h.div.class(
            "flex gap-3 rounded-lg border bg-popover p-3 text-foreground shadow-float outline-none"
          )
        )
        .children(calendar);

      let positioned = datePicker.positioner(h.div).children(popup);

      if (options.surface === "popover") {
        positioned = DatePickerPopup(h, datePicker).children(calendar);
      }

      const popupNode =
        options.surface === "sheet"
          ? h.dialog
              .attr("data-presentation", "sheet")
              .modal(options.open)
              .class("w-full max-w-md rounded-t-2xl bg-popover p-2")
              .children(positioned)
          : positioned;

      return DatePickerControl(h, { class: "w-full" }).children(
        DatePickerInput(h, datePicker).attr("aria-label", options.label),
        DatePickerTrigger(h, datePicker),
        popupNode
      );
    },
  });
