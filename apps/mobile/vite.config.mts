import { readFileSync } from "node:fs";
import path from "node:path";

import { MasonPostcss } from "@effect/ui-nativescript/node";
import { typescriptConfig } from "@nativescript/vite/typescript";
import * as Schema from "effect/Schema";
import { defineConfig, mergeConfig } from "vite";
import type { UserConfig } from "vite";

const appDir = import.meta.dirname;

const workspaceRoot = path.resolve(appDir, "../..");

const PackageJsonSchema = Schema.Struct({
  dependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});

const decodePackageJson = Schema.decodeSync(PackageJsonSchema);

const readPackageJson = (file: string) => {
  const raw: unknown = JSON.parse(readFileSync(file, "utf-8"));

  return decodePackageJson(raw);
};

const appPkg = readPackageJson(path.join(appDir, "package.json"));

const rootPkg = readPackageJson(path.join(workspaceRoot, "package.json"));

const appDeps = Object.keys(appPkg.dependencies ?? {});

const rootDeps = Object.keys(rootPkg.dependencies ?? {});

process.env.NS_VENDOR_EXCLUDE = rootDeps
  .filter((dep) => !appDeps.includes(dep))
  .join(",");

export default defineConfig(({ mode }): UserConfig => {
  const base = typescriptConfig({ mode }, { typeCheck: false });

  return mergeConfig(base, {
    build: {
      rolldownOptions: {
        output: {
          keepNames: true,
        },
      },
    },
    define: {
      __API_BASE_URL__: JSON.stringify(
        process.env.API_BASE_URL ?? "http://10.0.2.2:3000"
      ),
      __LINUX__: false,
      __WINDOWS__: false,
    },
    plugins: [
      {
        config(cfg: UserConfig) {
          cfg.css = {
            ...cfg.css,
            postcss: {
              plugins: MasonPostcss.plugins({ projectRoot: appDir }),
            },
          };
        },
        enforce: "post",
        name: "ns-mason-postcss",
      },
    ],
    resolve: {
      dedupe: [
        "@nativescript/core",
        "@triniwiz/nativescript-masonkit",
        "effect",
        "@effect/ui-nativescript",
      ],
    },
    server: {
      fs: {
        allow: [workspaceRoot],
      },
    },
  });
});
