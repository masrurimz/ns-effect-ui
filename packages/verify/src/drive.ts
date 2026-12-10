import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Exit, Schema } from "effect";
import { chromium } from "playwright-core";
import type { Locator, Page } from "playwright-core";

const root = fileURLToPath(new URL("../../../", import.meta.url));

const Target = Schema.Struct({
  id: Schema.optional(Schema.String),
  label: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  role: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
});

const Step = Schema.Union([
  Schema.Struct({ do: Schema.Literal("goto"), path: Schema.String }),
  Schema.Struct({
    do: Schema.Literal("viewport"),
    height: Schema.Finite,
    width: Schema.Finite,
  }),
  Schema.Struct({ do: Schema.Literal("reload") }),
  Schema.Struct({ ...Target.fields, do: Schema.Literal("click") }),
  Schema.Struct({
    ...Target.fields,
    do: Schema.Literal("fill"),
    value: Schema.String,
  }),
  Schema.Struct({
    ...Target.fields,
    do: Schema.Literal("expect"),
    gone: Schema.optional(Schema.Boolean),
    has: Schema.optional(Schema.String),
    value: Schema.optional(Schema.String),
  }),
  Schema.Struct({
    do: Schema.Literal("sql"),
    equals: Schema.String,
    query: Schema.String,
  }),
  Schema.Struct({
    do: Schema.Literal("shot"),
    name: Schema.String,
    viewport: Schema.optional(Schema.Boolean),
  }),
]);

type StepValue = typeof Step.Type;

type TargetValue = typeof Target.Type;

const StateSchema = Schema.Struct({
  container: Schema.String,
  webPort: Schema.Int,
});

const decodeSteps = Schema.decodeUnknownExit(
  Schema.fromJsonString(Schema.Array(Step))
);

const decodeState = Schema.decodeUnknownExit(
  Schema.fromJsonString(StateSchema)
);

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const [journeyFile = "", runArg] = process.argv.slice(2);

const run = runArg ?? process.env.VERIFY_RUN ?? "local";

if (journeyFile === "") {
  fail("Usage: bun packages/verify/src/drive.ts <journey.json> [run]");
}

const stateFile = path.join(root, ".verify", run, "state.json");

const stateExit = existsSync(stateFile)
  ? decodeState(readFileSync(stateFile, "utf-8"))
  : undefined;

const state =
  stateExit !== undefined && Exit.isSuccess(stateExit)
    ? stateExit.value
    : fail(`No healthy run "${run}". Run stack.ts up ${run} first.`);

const stepsExit = decodeSteps(readFileSync(journeyFile, "utf-8"));

const steps = Exit.isSuccess(stepsExit)
  ? stepsExit.value
  : fail(`Invalid journey ${journeyFile}: ${String(stepsExit.cause)}`);

const journey = path.basename(journeyFile, ".json");

const evidence = path.join(root, "artifacts", "verify", run, journey);

rmSync(evidence, { force: true, recursive: true });

mkdirSync(evidence, { recursive: true });

const logFile = path.join(evidence, "steps.log");

const log = (line: string): void => {
  console.log(line);
  appendFileSync(logFile, `${line}\n`);
};

const locate = (page: Page, target: TargetValue): Locator => {
  if (target.id !== undefined) {
    return page.locator(`[id="${target.id}"]`);
  }

  if (target.role !== undefined) {
    const byRole = page.locator(`[role="${target.role}"]`);

    return target.name === undefined
      ? byRole
      : byRole.filter({ hasText: target.name });
  }

  if (target.label !== undefined) {
    return page.getByLabel(target.label, { exact: true });
  }

  return page.getByText(target.text ?? "", { exact: true });
};

const describe = (step: StepValue): string => JSON.stringify(step);

const sqlValue = (query: string): string =>
  spawnSync(
    "docker",
    [
      "exec",
      state.container,
      "psql",
      "-U",
      "postgres",
      "-d",
      "app",
      "-tAc",
      query,
    ],
    { encoding: "utf-8" }
  ).stdout.trim();

const executablePath = process.env.VERIFY_BROWSER;

if (executablePath === undefined && !existsSync(chromium.executablePath())) {
  fail(
    "No Playwright Chromium. Set VERIFY_BROWSER=/usr/bin/chromium or run: bunx playwright-core install chromium"
  );
}

const browser = await chromium.launch(
  executablePath === undefined ? {} : { executablePath }
);

const page = await browser.newPage({ viewport: { height: 900, width: 1280 } });

const consoleErrors: string[] = [];

page.on("console", (message) => {
  if (message.type() === "error") {
    consoleErrors.push(message.text());
  }
});

page.on("pageerror", (error) => {
  consoleErrors.push(error.message);
});

const base = `http://127.0.0.1:${state.webPort}`;

const perform = async (step: StepValue): Promise<string> => {
  switch (step.do) {
    case "goto": {
      await page.goto(`${base}${step.path}`);

      return "ok";
    }

    case "viewport": {
      await page.setViewportSize({ height: step.height, width: step.width });

      return "ok";
    }

    case "reload": {
      await page.reload();

      return "ok";
    }

    case "click": {
      await locate(page, step).click({ timeout: 10_000 });

      return "ok";
    }

    case "fill": {
      await locate(page, step).fill(step.value, { timeout: 10_000 });

      return "ok";
    }

    case "expect": {
      const target = locate(page, step);

      if (step.gone === true) {
        await target.waitFor({ state: "detached", timeout: 10_000 });

        return "gone";
      }

      await target.first().waitFor({ state: "visible", timeout: 10_000 });

      if (step.value !== undefined) {
        const expected = step.value;
        const deadline = Date.now() + 10_000;

        const waitForValue = async (): Promise<string> => {
          const actual = await target
            .first()
            .evaluate((element) =>
              element instanceof HTMLInputElement ? element.value : ""
            )
            .catch(() => "");

          if (actual === expected) {
            return `value "${actual}"`;
          }

          if (Date.now() >= deadline) {
            throw new Error(`value "${actual}" after 10s, want "${expected}"`);
          }

          await page.waitForTimeout(100);

          return await waitForValue();
        };

        return await waitForValue();
      }

      if (step.has !== undefined) {
        const matched = target.filter({ hasText: step.has }).first();

        await matched.waitFor({ state: "visible", timeout: 10_000 });

        return `text "${(await matched.textContent()) ?? ""}"`;
      }

      return "visible";
    }

    case "sql": {
      const value = sqlValue(step.query);

      if (value !== step.equals) {
        throw new Error(`sql returned "${value}", want "${step.equals}"`);
      }

      return `sql "${value}"`;
    }

    case "shot": {
      await page.screenshot({
        fullPage: step.viewport !== true,
        path: path.join(evidence, `${step.name}.png`),
      });

      return `saved ${step.name}.png`;
    }

    default: {
      return fail(`Unknown step ${describe(step)}`);
    }
  }
};

const runFrom = async (index: number): Promise<boolean> => {
  const step = steps[index];

  if (step === undefined) {
    return true;
  }

  const number = String(index + 1).padStart(2, "0");

  try {
    log(`PASS ${number} ${describe(step)} -> ${await perform(step)}`);
  } catch (error) {
    log(`FAIL ${number} ${describe(step)} -> ${String(error)}`);

    await page.screenshot({
      fullPage: true,
      path: path.join(evidence, `failed-${number}.png`),
    });

    return false;
  }

  return await runFrom(index + 1);
};

log(`journey ${journey} run=${run} url=${base}`);

const passed = await runFrom(0);

log(`console errors: ${consoleErrors.length}`);

for (const message of consoleErrors) {
  log(`  ${message}`);
}

await browser.close();

log(`${passed ? "VERIFIED" : "FAILED"} ${journey}. Evidence: ${evidence}`);

process.exit(passed ? 0 : 1);
