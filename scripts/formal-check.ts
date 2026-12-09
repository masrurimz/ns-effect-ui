import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Exit, Schema } from "effect";

const root = fileURLToPath(new URL("../", import.meta.url));

const here = path.join(root, "specs/formal");

const binary = path.join(root, "node_modules/.bin/everystate");

interface Model {
  readonly constants: Readonly<Record<string, number | string>>;
  readonly rules: readonly string[];
  readonly variants: Readonly<Record<string, string>>;
}

const models = {
  AgentWrite: {
    constants: {
      ConsumeChecksPending: "TRUE",
      LockDelegation: "TRUE",
      Writers: '{"w1", "w2"}',
    },
    rules: ["TypeOK", "ApprovalAtMostOnce", "NoWriteAfterRevoke"],
    variants: {
      ConsumeChecksPending: "ApprovalAtMostOnce",
      LockDelegation: "NoWriteAfterRevoke",
    },
  },
  Delegation: {
    constants: { ExpiresAt: 2, ExpiryWorks: "TRUE", RevokeWorks: "TRUE" },
    rules: ["TypeOK", "NoUseAfterExpiry", "NoUseAfterRevocation"],
    variants: {
      ExpiryWorks: "NoUseAfterExpiry",
      RevokeWorks: "NoUseAfterRevocation",
    },
  },
  Reorg: {
    constants: { DueGuardWorks: "TRUE", EffectiveAt: 2 },
    rules: [
      "TypeOK",
      "AppliedImpliesDue",
      "AppliedAtMostOnce",
      "NewParentImpliesApplied",
    ],
    variants: { DueGuardWorks: "AppliedImpliesDue" },
  },
} satisfies Readonly<Record<string, Model>>;

const ResultSchema = Schema.Struct({
  distinct: Schema.optional(Schema.Number),
  message: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  status: Schema.String,
});

type Result = typeof ResultSchema.Type;

const decodeResult = Schema.decodeUnknownExit(
  Schema.fromJsonString(ResultSchema)
);

const config = (
  model: Model,
  off: string | undefined,
  rules: readonly string[]
): string => {
  const lines = [
    "SPECIFICATION Spec",
    "CONSTANTS",
    ...Object.entries(model.constants).map(([name, value]) => {
      let actual: number | string = value;

      if (off === name) {
        actual = "FALSE";
      }

      return `  ${name} = ${actual}`;
    }),
    ...rules.map((rule) => `INVARIANT ${rule}`),
    "CHECK_DEADLOCK FALSE",
  ];

  return `${lines.join("\n")}\n`;
};

const run = (args: readonly string[]): Result => {
  const out = spawnSync(binary, args, {
    encoding: "utf-8",
    maxBuffer: 268_435_456,
  });

  const text = out.stdout;

  const decoded = decodeResult(text);

  if (Exit.isSuccess(decoded)) {
    return decoded.value;
  }

  return { message: `${text}${out.stderr}`, status: "spawn-error" };
};

let failed = 0;

const say = (ok: boolean, text: string): void => {
  if (!ok) {
    failed += 1;
  }

  console.log(`${ok ? "PASS" : "FAIL"} ${text}`);
};

for (const [name, model] of Object.entries(models)) {
  const tla = path.join(here, `${name}.tla`);

  const dir = mkdtempSync(path.join(tmpdir(), "everystate-"));

  const realCfg = path.join(dir, `${name}.cfg`);

  writeFileSync(realCfg, config(model, undefined, model.rules));

  const real = run([tla, "-config", realCfg, "-workers", "2", "-json"]);

  say(
    real.status === "ok",
    `${name} real: ${real.status}${real.name === undefined ? "" : ` ${real.name}`}, ${real.distinct} states`
  );

  for (const [guard, rule] of Object.entries(model.variants)) {
    const variantCfg = path.join(dir, `${name}.${guard}.cfg`);

    writeFileSync(variantCfg, config(model, guard, [rule]));

    const res = run([tla, "-config", variantCfg, "-workers", "2", "-json"]);

    say(
      res.status === "invariant" && res.name === rule,
      `${name} without ${guard}: ${res.status === "invariant" ? `breaks ${res.name}` : res.status} (must break ${rule})`
    );
  }

  for (const kind of ["good", "bad"]) {
    const trace = path.join(here, "traces", `${name}.${kind}.jsonl`);

    const res = run([
      "conform",
      "-trace",
      trace,
      "-config",
      realCfg,
      "-json",
      tla,
    ]);

    const want = kind === "good" ? "conforms" : "mismatch";

    say(
      res.status === want,
      `${name} conform ${kind}: ${res.status} (want ${want})`
    );
  }
}

process.exit(failed ? 1 : 0);
