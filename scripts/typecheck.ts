import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

const packages = [
  "packages/access/tsconfig.json",
  "packages/domain/tsconfig.json",
  "packages/contracts/tsconfig.json",
  "packages/db/tsconfig.json",
  "packages/identity/tsconfig.json",
  "packages/shared-app/tsconfig.json",
];

const apps = readdirSync(path.join(root, "apps"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => `apps/${entry.name}/tsconfig.json`);

const projects = [...packages, ...apps];

const fast = process.argv.includes("--fast");

const binary = path.join(
  root,
  "node_modules/.bin",
  fast ? "tsrs" : "effect-tsrs"
);

for (const project of projects) {
  const result = spawnSync(
    binary,
    fast
      ? ["--noEmit", "-p", project]
      : ["diagnostics", "--project", project, "--strict"],
    { cwd: root, stdio: "inherit" }
  );

  if (result.status !== 0) {
    console.error(`typecheck failed: ${project}`);

    process.exit(result.status ?? 1);
  }
}
