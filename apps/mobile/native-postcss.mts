import { MasonPostcss } from "@effect/ui-nativescript/node";
import type { AcceptedPlugin, Plugin } from "postcss";

export const dropStartingStyle: Plugin = {
  postcssPlugin: "ns-drop-starting-style",
  Once(root) {
    root.walkAtRules("starting-style", (atRule) => {
      atRule.remove();
    });
  },
};

export const nativeCssPlugins = (
  projectRoot: string
): Array<AcceptedPlugin> => [
  ...MasonPostcss.plugins({ projectRoot }),
  dropStartingStyle,
];
