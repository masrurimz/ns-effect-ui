import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@effect\/ui-nativescript\/internal\/(?<path>.*)$/u,
        replacement: fileURLToPath(
          new URL("packages/ui-nativescript/src/internal/$1", import.meta.url)
        ),
      },
      {
        find: /^@effect\/ui-nativescript-desktop\/internal\/(?<path>.*)$/u,
        replacement: fileURLToPath(
          new URL(
            "packages/ui-nativescript-desktop/src/internal/$1",
            import.meta.url
          )
        ),
      },
    ],
  },
  test: {
    include: [
      "packages/**/*.test.ts",
      "apps/mobile/*.test.ts",
      "apps/mobile/src/**/*.test.ts",
      "apps/api/test/**/*.test.ts",
      "scripts/**/*.test.ts",
    ],
  },
});
