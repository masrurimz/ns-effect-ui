import type { Component } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { VirtualList } from "effect/ui/kit";

import { cn } from "./cn.ts";

export type VirtualListParts = Component.Headless.Parts<typeof VirtualList>;

interface ClassOption {
  readonly class?: string | undefined;
}

type ItemOptions = ClassOption & {
  readonly index: number;

  readonly key: string;
};

export const VirtualListViewport = <Msg>(
  h: Html.H<Msg>,
  virtualList: VirtualListParts,
  options: ClassOption = {}
) =>
  virtualList.viewport(
    h.div.class(
      cn(
        "bg-background h-80 overflow-y-auto overscroll-contain rounded-md border text-[13px]",
        options.class
      )
    )
  );

export const VirtualListItems = <Msg>(
  h: Html.H<Msg>,
  virtualList: VirtualListParts,
  options: ClassOption = {}
) => virtualList.list(h.div.class(cn("flex flex-col", options.class)));

export const VirtualListItem = <Msg>(
  h: Html.H<Msg>,
  virtualList: VirtualListParts,
  options: ItemOptions
) =>
  virtualList.item({
    element: h.div
      .key(options.key)
      .class(
        cn(
          "border-border/60 flex min-h-9 shrink-0 items-center gap-3 border-b px-3",
          options.class
        )
      ),
    index: options.index,
  });

export const VirtualListTable = <Msg>(
  h: Html.H<Msg>,
  virtualList: VirtualListParts,
  options: ClassOption = {}
) =>
  virtualList.table(
    h.table.class(
      cn("w-full border-separate border-spacing-0 text-left", options.class)
    )
  );

export const VirtualListTableHeader = <Msg>(
  h: Html.H<Msg>,
  options: ClassOption = {}
) =>
  h.thead.class(
    cn(
      "bg-muted text-muted-foreground sticky top-0 z-10 text-xs",
      options.class
    )
  );

export const VirtualListTableHead = <Msg>(
  h: Html.H<Msg>,
  options: ClassOption = {}
) =>
  h.th
    .class(cn("h-9 border-b px-3 font-medium whitespace-nowrap", options.class))
    .attr("scope", "col");

export const VirtualListTableBody = <Msg>(
  h: Html.H<Msg>,
  virtualList: VirtualListParts
) => virtualList.list(h.tbody);

export const VirtualListTableRow = <Msg>(
  h: Html.H<Msg>,
  virtualList: VirtualListParts,
  options: ItemOptions
) =>
  virtualList.item({
    element: h.tr
      .key(options.key)
      .class(
        cn("hover:bg-accent/60 transition-colors duration-150", options.class)
      ),
    index: options.index,
  });

export const VirtualListTableCell = <Msg>(
  h: Html.H<Msg>,
  options: ClassOption = {}
) =>
  h.td.class(
    cn("border-border/60 h-9 border-b px-3 whitespace-nowrap", options.class)
  );
