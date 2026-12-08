import { BunRuntime, BunServices } from "@effect/platform-bun";
import {
  Console,
  Effect,
  FileSystem,
  Option,
  Schedule,
  Schema,
  Stream,
} from "effect";
import { Command, Flag } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import type { Scope } from "effect/Scope";

import {
  parseLogcat,
  parsePssMb,
  parseStartTime,
  summarize,
} from "./bench-parse.ts";
import type { BenchResult, Metric } from "./bench-parse.ts";

const PACKAGE_NAME = "org.nativescript.effectui";

const ACTIVITY = "com.tns.NativeScriptActivity";

const MODES = ["rows", "list", "update"] as const;

type BenchMode = (typeof MODES)[number];

interface Options {
  readonly apk: string | undefined;
  readonly runs: number;
  readonly out: string;
  readonly serial: string | undefined;
}

class BenchError extends Schema.TaggedError<BenchError>()("BenchError", {
  message: Schema.String,
}) {}

const adb: (
  options: Options,
  args: readonly string[],
  allowFailure?: boolean
) => Effect.Effect<
  string,
  BenchError,
  ChildProcessSpawner.ChildProcessSpawner
> = Effect.fn("bench.adb")(function* adb(
  options: Options,
  args: readonly string[],
  allowFailure = false
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const fullArgs =
    options.serial === undefined ? args : ["-s", options.serial, ...args];

  const run: Effect.Effect<
    { readonly exitCode: number; readonly output: string },
    BenchError,
    Scope
  > = Effect.gen(function* run() {
    const handle = yield* spawner.spawn(ChildProcess.make("adb", fullArgs));
    const output = yield* handle.all.pipe(Stream.decodeText(), Stream.mkString);
    const exitCode = yield* handle.exitCode;

    return { exitCode, output };
  }).pipe(
    Effect.mapError(
      () =>
        new BenchError({
          message: `adb ${args.join(" ")} could not run`,
        })
    )
  );

  const { exitCode, output } = yield* Effect.scoped(run);

  if (!allowFailure && exitCode !== 0) {
    yield* new BenchError({
      message: `adb ${args.join(" ")} failed: ${output.trim() || "no output"}`,
    });
  }

  return output;
});

const chooseDevice: (
  options: Options
) => Effect.Effect<
  string,
  BenchError,
  ChildProcessSpawner.ChildProcessSpawner
> = Effect.fn("bench.chooseDevice")(function* chooseDevice(options: Options) {
  if (options.serial !== undefined) {
    yield* adb(options, ["shell", "echo", "ok"], true);

    return options.serial;
  }

  const output = yield* adb(options, ["devices"]);

  const devices = output
    .split("\n")
    .slice(1)
    .map((line) => line.trim().split(/\s+/u))
    .filter(
      (parts): parts is [string, string] =>
        parts[0] !== undefined && parts[1] === "device"
    )
    .map((parts) => parts[0]);

  const [serial] = devices;

  if (serial === undefined) {
    return yield* new BenchError({
      message:
        "No ADB device or emulator is available. Start an emulator or connect a device, then rerun the bench.",
    });
  }

  if (devices.length > 1) {
    return yield* new BenchError({
      message: `More than one ADB device is available (${devices.join(", ")}). Rerun with --serial <id>.`,
    });
  }

  return serial;
});

const expectedMetric = (mode: BenchMode): Metric => {
  if (mode === "list") {
    return "M2v";
  }

  if (mode === "rows") {
    return "M2";
  }

  return "M3";
};

const waitForResults: (
  options: Options,
  mode: BenchMode
) => Effect.Effect<
  BenchResult[],
  BenchError,
  ChildProcessSpawner.ChildProcessSpawner
> = Effect.fn("bench.waitForResults")(function* waitForResults(
  options: Options,
  mode: BenchMode
) {
  const metric = expectedMetric(mode);
  const required = mode === "update" ? 20 : 1;

  let found: BenchResult[] | undefined;

  yield* Effect.repeat(
    Effect.gen(function* poll() {
      if (found !== undefined) {
        return;
      }

      const logcat = yield* adb(options, ["logcat", "-d"]);

      const results = parseLogcat(logcat).filter(
        (result) => result.metric === metric
      );

      if (results.length >= required) {
        found = results.slice(-required);
      }
    }),
    Schedule.spaced("250 millis").pipe(
      Schedule.while(() => found === undefined),
      Schedule.upTo({ times: 60 })
    )
  );

  if (found === undefined) {
    return yield* new BenchError({
      message: `Bench mode ${mode} did not emit ${required} ${metric} result(s) from logcat`,
    });
  }

  return found;
});

const ensureAppInstalled: (
  options: Options
) => Effect.Effect<void, BenchError, ChildProcessSpawner.ChildProcessSpawner> =
  Effect.fn("bench.ensureAppInstalled")(function* ensureAppInstalled(
    options: Options
  ) {
    const output = yield* adb(options, ["shell", "pm", "path", PACKAGE_NAME]);

    if (
      output.trim() === "" ||
      output.includes("No such") ||
      !output.includes(PACKAGE_NAME)
    ) {
      yield* new BenchError({
        message: `Android app ${PACKAGE_NAME} is not installed. Build an APK in CI and run: bun scripts/bench-android.ts --apk <apk>`,
      });
    }
  });

const runOnce: (
  options: Options,
  mode: BenchMode,
  run: number
) => Effect.Effect<
  BenchResult[],
  BenchError,
  ChildProcessSpawner.ChildProcessSpawner
> = Effect.fn("bench.runOnce")(function* runOnce(
  options: Options,
  mode: BenchMode,
  run: number
) {
  yield* adb(options, ["shell", "am", "force-stop", PACKAGE_NAME], true);
  yield* adb(options, ["logcat", "-c"], true);

  const startOutput = yield* adb(options, [
    "shell",
    "am",
    "start",
    "-W",
    "-n",
    `${PACKAGE_NAME}/${ACTIVITY}`,
    "-e",
    "benchMode",
    mode,
  ]);

  if (startOutput.includes("Error:")) {
    yield* new BenchError({
      message: `am start failed for ${mode}: ${startOutput.trim()}`,
    });
  }

  const results = yield* waitForResults(options, mode);

  const meminfo = yield* adb(options, [
    "shell",
    "dumpsys",
    "meminfo",
    PACKAGE_NAME,
  ]);

  return [
    { metric: "M1", run, unit: "ms", value: parseStartTime(startOutput) },
    ...results.map((result) => ({ ...result, metric: result.metric, run })),
    { metric: "M5", run, unit: "MB", value: parsePssMb(meminfo) },
  ];
});

const bench = Command.make(
  "bench-android",
  {
    apk: Flag.String("apk").pipe(
      Flag.withDescription("Install this APK before benchmarking"),
      Flag.optional
    ),
    out: Flag.String("out").pipe(
      Flag.withDescription("Where to write the summary JSON"),
      Flag.withDefault("bench.json")
    ),
    runs: Flag.String("runs").pipe(
      Flag.withDescription("Benchmark runs per mode"),
      Flag.withDefault("5"),
      Flag.withSchema(
        Schema.FiniteFromString.pipe(
          Schema.check(Schema.isInt(), Schema.isGreaterThan(0))
        )
      )
    ),
    serial: Flag.String("serial").pipe(
      Flag.withDescription("adb device or emulator serial"),
      Flag.optional
    ),
  },
  Effect.fn(function* bench(input) {
    const options: Options = {
      apk: Option.getOrUndefined(input.apk),
      out: input.out,
      runs: input.runs,
      serial: Option.getOrUndefined(input.serial),
    };

    const chosenSerial = yield* chooseDevice(options);
    const active: Options = { ...options, serial: chosenSerial };

    yield* active.apk === undefined
      ? ensureAppInstalled(active)
      : adb(active, ["install", "-r", active.apk]);

    const all: BenchResult[] = [];

    for (const mode of MODES) {
      for (let run = 1; run <= active.runs; run += 1) {
        all.push(...(yield* runOnce(active, mode, run)));
      }
    }

    const summary = summarize(all);
    const required: Metric[] = ["M1", "M2", "M2v", "M3", "M5"];
    const missing = required.filter((metric) => !summary[metric]);

    if (missing.length > 0) {
      yield* new BenchError({
        message: `Bench did not collect all metrics. Missing: ${missing.join(", ")}`,
      });
    }

    const fs = yield* FileSystem.FileSystem;

    yield* fs.writeFileString(
      active.out,
      `${JSON.stringify(summary, null, 2)}\n`
    );
    yield* Console.log(`Wrote ${active.out}`);
  })
).pipe(
  Command.withDescription(
    "Measure Android cold start, list scroll, row layout, update and PSS metrics."
  ),
  Command.withExamples([
    {
      command: "bun scripts/bench-android.ts --apk apps/mobile/build.apk",
      description: "Install an APK and run 5 benchmark rounds per mode",
    },
    {
      command: "bun scripts/bench-android.ts --serial emulator-5554 --runs 3",
      description: "Benchmark 3 rounds on a specific emulator",
    },
  ])
);

BunRuntime.runMain(
  bench.pipe(
    Command.run({ version: "0.1.0" }),
    Effect.provide(BunServices.layer)
  )
);
