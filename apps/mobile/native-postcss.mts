import { MasonPostcss } from "@effect/ui-nativescript/node";
import type { AcceptedPlugin, Plugin } from "postcss";

export const dropStartingStyle: Plugin = {
  Once(root) {
    root.walkAtRules("starting-style", (atRule) => {
      atRule.remove();
    });
  },
  postcssPlugin: "ns-drop-starting-style",
};

export const fractionPercentOpacity: Plugin = {
  Once(root) {
    root.walkDecls("opacity", (decl) => {
      const match = /^(?<value>[+-]?(?:\d+(?:\.\d+)?|\.\d+))%$/u.exec(
        decl.value.trim()
      );

      if (match?.groups !== undefined) {
        decl.value = String(Number(match.groups.value ?? "0") / 100);
      }
    });
  },
  postcssPlugin: "ns-fraction-percent-opacity",
};

export const nativeCssPlugins = (projectRoot: string): AcceptedPlugin[] => [
  ...MasonPostcss.plugins({ projectRoot }),
  dropStartingStyle,
  fractionPercentOpacity,
];
