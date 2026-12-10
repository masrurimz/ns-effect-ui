import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { coverage } from "./coverage.ts";
import type { Check, Entry } from "./coverage.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));

const src = path.join(root, "packages/verify/src");

const args = process.argv.slice(2);

const runIndex = args.indexOf("--run");

const run = runIndex === -1 ? "local" : (args[runIndex + 1] ?? "local");

const ids = args.filter(
  (arg, index) =>
    !arg.startsWith("--") && (runIndex === -1 || index !== runIndex + 1)
);

interface Row {
  readonly evidence: string;
  readonly name: string;
  readonly ok: boolean;
  readonly rule: string;
}

const exec = (command: string, commandArgs: readonly string[]) => {
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    encoding: "utf-8",
    maxBuffer: 268_435_456,
  });

  const output = `${result.stdout}${result.stderr}`;

  process.stdout.write(output);

  return { ok: result.status === 0, output };
};

const lastMatch = (output: string, pattern: RegExp): string =>
  output
    .split("\n")
    .findLast((line) => pattern.test(line))
    ?.trim() ?? "no summary line";

const passCount = (output: string): number =>
  output.split("\n").filter((line) => line.startsWith("PASS ")).length;

const git = (gitArgs: readonly string[]): string[] =>
  spawnSync("git", gitArgs, { cwd: root, encoding: "utf-8" })
    .stdout.split("\n")
    .filter((line) => line !== "");

const changedFiles = (): string[] => {
  const [base = "HEAD"] = git(["merge-base", "HEAD", "origin/main"]);

  return [
    ...new Set([
      ...git(["diff", "--name-only", base]),
      ...git(["ls-files", "--others", "--exclude-standard"]),
    ]),
  ];
};

const touches = (entry: Entry, files: readonly string[]): boolean =>
  files.some((file) =>
    entry.covers.some((glob) => path.matchesGlob(file, glob))
  );

const withNeeds = (wanted: ReadonlySet<string>): Entry[] => {
  const all = new Set(wanted);

  for (const entry of coverage.toReversed()) {
    if (all.has(entry.id) && entry.check.kind === "journey") {
      for (const need of entry.check.needs) {
        all.add(need);
      }
    }
  }

  return coverage.filter((entry) => all.has(entry.id));
};

const vitestLine = /Tests\s+\d+/u;

const runCheck = (
  entry: Entry,
  check: Exclude<Check, { readonly kind: "journey" | "websweep" }>
): Row => {
  const base = { name: entry.id, rule: entry.rule };

  if (check.kind === "model") {
    const model = exec("bun", [path.join(src, "formal.ts"), check.model]);

    const witness = exec("bun", ["run", "test", ...check.witness]);

    return {
      ...base,
      evidence: `${check.model}: ${passCount(model.output)} formal assertions pass. Witness: ${lastMatch(witness.output, vitestLine)}`,
      ok: model.ok && witness.ok,
    };
  }

  const tests = exec("bun", ["run", "test", ...check.files]);

  return {
    ...base,
    evidence: lastMatch(tests.output, vitestLine),
    ok: tests.ok,
  };
};

const sweepFailures = (output: string): readonly string[] => {
  const lines = output.split("\n");

  const start = lines.findIndex((line) => line.trim() === "## Failures");

  if (start === -1) {
    return [];
  }

  return lines
    .slice(start + 1)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2))
    .filter((line) => line !== "None.");
};

const sweepEvidence = (output: string, ok: boolean): string => {
  const failures = sweepFailures(output);

  const shown = failures
    .slice(0, 3)
    .join("; ")
    .replaceAll("|", String.raw`\|`);

  const more = failures.length > 3 ? "; ..." : "";

  if (!ok && failures.length === 0) {
    return `artifacts/verify/websweep/report.md, ${lastMatch(output, /Result:/u)}`;
  }

  return `artifacts/verify/websweep/report.md, ${failures.length} failure(s)${shown === "" ? "" : `: ${shown}${more}`}`;
};

const runWebChecks = (entries: readonly Entry[]): Row[] => {
  const journeys = entries.filter((entry) => entry.check.kind === "journey");

  const sweeps = entries.filter((entry) => entry.check.kind === "websweep");

  const up = exec("bun", [path.join(src, "stack.ts"), "up", run]);

  if (!up.ok) {
    return [
      ...(journeys.length > 0
        ? [
            {
              evidence: `stack.ts up failed, see .verify/${run}/`,
              name: "stack",
              ok: false,
              rule: "The isolated web, API and Postgres stack starts.",
            },
          ]
        : []),
      ...sweeps.map((entry): Row => ({
        evidence: `stack.ts up failed, see .verify/${run}/`,
        name: entry.id,
        ok: false,
        rule: entry.rule,
      })),
    ];
  }

  const journeyRows = journeys.map((entry): Row => {
    const drive = exec("bun", [
      path.join(src, "drive.ts"),
      path.join(root, "packages/verify/journeys", `${entry.id}.json`),
      run,
    ]);

    return {
      evidence: `artifacts/verify/${run}/${entry.id}/, ${lastMatch(drive.output, /^console errors/u)}`,
      name: entry.id,
      ok: drive.ok,
      rule: entry.rule,
    };
  });

  const sweepRows = sweeps.map((entry): Row => {
    const sweep = exec("bun", [path.join(src, "websweep.ts"), run]);

    return {
      evidence: sweepEvidence(sweep.output, sweep.ok),
      name: entry.id,
      ok: sweep.ok,
      rule: entry.rule,
    };
  });

  exec("bun", [path.join(src, "stack.ts"), "down", run]);

  return [...journeyRows, ...sweepRows];
};

const sourceFile = (file: string): boolean =>
  path.matchesGlob(file, "{apps,packages}/*/src/**") &&
  !file.startsWith("packages/ui-nativescript") &&
  !file.startsWith("packages/verify/");

if (args.includes("--list")) {
  for (const entry of coverage) {
    console.log(
      `${entry.id} (${entry.check.kind})\n  ${entry.rule}\n  covers ${entry.covers.join(", ")}`
    );
  }

  process.exit(0);
}

const unknown = ids.filter((id) => !coverage.some((entry) => entry.id === id));

if (unknown.length > 0) {
  console.error(
    `Unknown check ${unknown.join(", ")}. Run bun run proof --list to see the ids.`
  );
  process.exit(2);
}

interface Plan {
  readonly rows: readonly Row[];
  readonly scope: string;
  readonly selected: readonly Entry[];
  readonly uncovered: readonly string[] | undefined;
}

const journeysOnly = (): Entry[] =>
  coverage.filter((entry) => entry.check.kind === "journey");

const plan = (): Plan => {
  if (args.includes("--all")) {
    const gate = exec("bun", ["run", "check"]);

    return {
      rows: [
        {
          evidence: `${lastMatch(gate.output, vitestLine)}. ${passCount(gate.output)} formal assertions pass.`,
          name: "gate",
          ok: gate.ok,
          rule: "Lint, format, tsc 7, formal models and every Vitest test pass.",
        },
      ],
      scope: "everything",
      selected: journeysOnly(),
      uncovered: undefined,
    };
  }

  if (args.includes("--journeys")) {
    return {
      rows: [],
      scope: "every journey",
      selected: journeysOnly(),
      uncovered: undefined,
    };
  }

  if (ids.length > 0) {
    return {
      rows: [],
      scope: ids.join(", "),
      selected: withNeeds(new Set(ids)),
      uncovered: undefined,
    };
  }

  const changed = changedFiles();

  const lint = exec("bun", ["run", "lint"]);

  const fmt = exec("bun", ["run", "fmt"]);

  const types = exec("bun", ["run", "typecheck"]);

  return {
    rows: [
      {
        evidence: `lint ${lint.ok ? "clean" : "failed"}, format ${fmt.ok ? "clean" : "failed"}, tsc 7 ${types.ok ? "clean" : "failed"}`,
        name: "static",
        ok: lint.ok && fmt.ok && types.ok,
        rule: "Lint, format and tsc 7 with Effect rules pass.",
      },
    ],
    scope: `${changed.length} files changed since origin/main`,
    selected: withNeeds(
      new Set(
        coverage
          .filter((entry) => touches(entry, changed))
          .map((entry) => entry.id)
      )
    ),
    uncovered: changed.filter(
      (file) =>
        sourceFile(file) && !coverage.some((entry) => touches(entry, [file]))
    ),
  };
};

const { scope, selected, uncovered, ...planned } = plan();

const webChecks = selected.filter(
  (entry) => entry.check.kind === "journey" || entry.check.kind === "websweep"
);

const rows: readonly Row[] = [
  ...planned.rows,
  ...selected.flatMap((entry) =>
    entry.check.kind === "journey" || entry.check.kind === "websweep"
      ? []
      : [runCheck(entry, entry.check)]
  ),
  ...(webChecks.length > 0 ? runWebChecks(webChecks) : []),
];

const [head = "unknown"] = git(["rev-parse", "--short", "HEAD"]);

const tree =
  git(["status", "--porcelain"]).length === 0
    ? "clean"
    : "with uncommitted changes";

const passed = rows.every((row) => row.ok);

const coverageNote = (files: readonly string[] | undefined): string => {
  if (files === undefined) {
    return "Checks were chosen by hand, so changed files were not matched against the coverage list.";
  }

  if (files.length === 0) {
    return "Every changed source file is covered by a named check.";
  }

  return `Changed with no named check:\n\n${files.map((file) => `- \`${file}\``).join("\n")}`;
};

const report = [
  `# Proof ${run}`,
  "",
  `Commit \`${head}\`, tree ${tree}. Scope: ${scope}. Result: ${passed ? "PASS" : "FAIL"}.`,
  "",
  "| Check | Rule | Result | Evidence |",
  "| --- | --- | --- | --- |",
  ...rows.map(
    (row) =>
      `| ${row.name} | ${row.rule} | ${row.ok ? "PASS" : "FAIL"} | ${row.evidence} |`
  ),
  "",
  coverageNote(uncovered),
  "",
  "Not covered by any proof: native apps (CI builds only) and desktop hosts.",
  "",
].join("\n");

const reportDir = path.join(root, "artifacts/verify", run);

mkdirSync(reportDir, { recursive: true });

writeFileSync(path.join(reportDir, "report.md"), report);

console.log(`\n${report}\nReport: artifacts/verify/${run}/report.md`);

process.exit(passed ? 0 : 1);
