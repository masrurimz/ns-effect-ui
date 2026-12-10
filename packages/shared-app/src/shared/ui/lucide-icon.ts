import type { Html } from "effect/ui/html";
import type { IconNode } from "lucide";

export const LucideIcon = <Msg>(
  h: Html.H<Msg>,
  node: IconNode,
  className?: string
) =>
  h
    .el("svg")
    .attrs({
      "aria-hidden": "true",
      class: className ?? "size-4 shrink-0",
      fill: "none",
      stroke: "currentColor",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "stroke-width": "2",
      viewBox: "0 0 24 24",
    })
    .children(
      node.map(([tag, attrs]) =>
        h
          .el(tag)
          .attrs(
            Object.fromEntries(
              Object.entries(attrs).map(([key, value]) => [key, String(value)])
            )
          )
      )
    );
