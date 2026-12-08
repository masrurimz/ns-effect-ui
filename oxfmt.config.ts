import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

export default defineConfig({
  ...ultracite,
  ignorePatterns: [
    ...(ultracite.ignorePatterns ?? []),
    "packages/ui-nativescript/**",
    "packages/ui-nativescript-desktop/**",
    "apps/*/dist/**",
    "apps/mobile/platforms/**",
    "**/App_Resources/**",
    "tools/oxlint/anti-slop/**",
    ".agents/skills/**",
  ],
});
