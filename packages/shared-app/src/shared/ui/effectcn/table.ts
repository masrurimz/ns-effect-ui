import type { Html } from "effect/ui/html";

import { cn } from "./cn.ts";

interface ClassOption {
  readonly class?: string | undefined;
}

const sizes = {
  default: "[&_td]:px-3 [&_td]:py-2.5 [&_th]:h-9 [&_th]:px-3",
  sm: "text-xs [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:h-8 [&_th]:px-2.5",
} as const;

export type TableSize = keyof typeof sizes;

export const TableContainer = <Msg>(
  h: Html.H<Msg>,
  options: ClassOption = {}
) => h.div.class(cn("relative w-full overflow-auto", options.class));

export const Table = <Msg>(
  h: Html.H<Msg>,
  options: ClassOption & {
    readonly size?: TableSize | undefined;
    readonly striped?: boolean | undefined;
  } = {}
) =>
  h.table.class(
    cn(
      "text-foreground w-full caption-bottom border-collapse text-[13px]",
      sizes[options.size ?? "default"],
      options.striped === true && "[&_tbody_tr:nth-child(even)]:bg-muted/60",
      options.class
    )
  );

export const TableHeader = <Msg>(
  h: Html.H<Msg>,
  options: ClassOption & { readonly sticky?: boolean | undefined } = {}
) =>
  h.thead.class(
    cn(
      "[&_tr]:border-b [&_tr]:hover:bg-transparent",
      options.sticky === true &&
        "bg-background sticky top-0 z-10 shadow-[inset_0_-1px_0_var(--border)]",
      options.class
    )
  );

export const TableBody = <Msg>(h: Html.H<Msg>, options: ClassOption = {}) =>
  h.tbody.class(cn("[&_tr:last-child]:border-0", options.class));

export const TableFooter = <Msg>(h: Html.H<Msg>, options: ClassOption = {}) =>
  h.tfoot.class(
    cn(
      "bg-muted/50 border-t font-medium [&_tr]:hover:bg-transparent",
      options.class
    )
  );

export const TableRow = <Msg>(
  h: Html.H<Msg>,
  options: ClassOption & { readonly selected?: boolean | undefined } = {}
) =>
  h.tr
    .class(
      cn(
        "hover:bg-muted/50 data-[selected]:bg-brand-wash border-b transition-colors duration-150",
        options.class
      )
    )
    .attr("data-selected", options.selected === true ? "" : undefined);

export const TableHead = <Msg>(h: Html.H<Msg>, options: ClassOption = {}) =>
  h.th.class(
    cn(
      "text-muted-foreground text-left align-middle text-xs font-medium whitespace-nowrap",
      "has-[[role=checkbox]]:w-px has-[[role=checkbox]]:pr-0",
      options.class
    )
  );

export const TableCell = <Msg>(h: Html.H<Msg>, options: ClassOption = {}) =>
  h.td.class(
    cn(
      "align-middle whitespace-nowrap has-[[role=checkbox]]:w-px has-[[role=checkbox]]:pr-0",
      options.class
    )
  );

export const TableCaption = <Msg>(h: Html.H<Msg>, options: ClassOption = {}) =>
  h.caption.class(cn("text-muted-foreground mt-3 text-xs", options.class));

export const TableSortButton = <Msg>(
  h: Html.H<Msg>,
  options: ClassOption & {
    readonly direction?: "ascending" | "descending" | "none" | undefined;
  } = {}
) =>
  h.button
    .attr("type", "button")
    .attr("data-direction", options.direction ?? "none")
    .class(
      cn(
        "text-muted-foreground -mx-1.5 inline-flex h-7 items-center gap-1.5 rounded-sm px-1.5 font-medium outline-none",
        "hover:bg-accent hover:text-foreground focus-visible:ring-ring/40 transition-colors duration-150 focus-visible:ring-2",
        "data-[direction=ascending]:text-foreground data-[direction=descending]:text-foreground",
        "after:size-1.5 after:border-r-[1.5px] after:border-b-[1.5px] after:border-current after:opacity-40 after:content-['']",
        "after:-translate-y-0.5 after:rotate-45 after:transition-[rotate,translate] after:duration-150",
        "data-[direction=ascending]:after:translate-y-0.5 data-[direction=ascending]:after:rotate-[225deg]",
        "data-[direction=ascending]:after:opacity-100 data-[direction=descending]:after:opacity-100",
        options.class
      )
    );
