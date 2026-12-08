import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

import {
  parseLogcat,
  parsePssMb,
  parseStartTime,
  summarize,
} from "./bench-parse.ts";
import type { BenchResult, Metric } from "./bench-parse.ts";

declare const Bun: {
  readonly argv: string[];
  exit: (code: number) => never;
  sleep: (ms: number) => Promise<void>;
};

const PACKAGE_NAME = "org.nativescript.effectui";

const ACTIVITY = "com.tns.NativeScriptActivity";

const MODES = ["rows", "list", "update"] as const;

type BenchMode = (typeof MODES)[number];

interface Options {
  apk?: string;
  runs: number;
  out: string;
  serial?: string;
}

const parseOptions = (args: string[]): Options => {
  const options: Options = { out: "bench.json", runs: 5 };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];

    if (arg === undefined) {
      continue;
    }

    const value = args[i + 1];

    if (arg === "--apk") {
      if (value === undefined) {
        throw new Error("--apk needs a value");
      }

      options.apk = value;
      i += 1;
    } else if (arg === "--runs") {
      options.runs = Number(value ?? "");
      i += 1;
    } else if (arg === "--out") {
      if (value === undefined) {
        throw new Error("--out needs a value");
      }

      options.out = value;
      i += 1;
    } else if (arg === "--serial") {
      if (value === undefined) {
        throw new Error("--serial needs a value");
      }

      options.serial = value;
      i += 1;
    } else if (arg === "--help" || arg === "-h") {
      throw new Error(
        "Usage: bun scripts/bench-android.ts [--apk <path>] [--runs 5] [--out bench.json] [--serial <adb-serial>]"
      );
    }
  }

  if (!Number.isInteger(options.runs) || options.runs < 1) {
    throw new Error("--runs must be a positive integer");
  }

  return options;
};

const adb = (
  options: Options,
  args: string[],
  allowFailure = false
): string => {
  const fullArgs =
    options.serial === undefined ? args : ["-s", options.serial, ...args];

  const result = spawnSync("adb", fullArgs, {
    encoding: "utf-8",
    maxBuffer: 32 * 1024 * 1024,
  });

  if (result.error) {
    throw result.error;
  }

  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;

  if (!allowFailure && result.status !== 0) {
    throw new Error(
      `adb ${args.join(" ")} failed: ${output.trim() || "no output"}`
    );
  }

  return output;
};

const chooseDevice = (options: Options): string => {
  if (options.serial !== undefined) {
    adb(options, ["shell", "echo", "ok"], true);

    return options.serial;
  }

  const output = adb(options, ["devices"]);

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
    throw new Error(
      "No ADB device or emulator is available. Start an emulator or connect a device, then rerun the bench."
    );
  }

  if (devices.length > 1) {
    throw new Error(
      `More than one ADB device is available (${devices.join(", ")}). Rerun with --serial <id>.`
    );
  }

  return serial;
};

const expectedMetric = (mode: BenchMode): Metric => {
  if (mode === "list") {
    return "M2v";
  }

  if (mode === "rows") {
    return "M2";
  }

  return "M3";
};

const waitForResults = async (
  options: Options,
  mode: BenchMode
): Promise<BenchResult[]> => {
  const metric = expectedMetric(mode);
  const required = mode === "update" ? 20 : 1;
  const deadline = Date.now() + 15_000;

  const poll = async (): Promise<BenchResult[]> => {
    const logcat = adb(options, ["logcat", "-d"]);

    const results = parseLogcat(logcat).filter(
      (result) => result.metric === metric
    );

    if (results.length >= required) {
      return results.slice(-required);
    }

    if (Date.now() >= deadline) {
      throw new Error(
        `Bench mode ${mode} did not emit ${required} ${metric} result(s) from logcat`
      );
    }

    await Bun.sleep(250);

    return await poll();
  };

  return await poll();
};

const ensureAppInstalled = (options: Options) => {
  const output = adb(options, ["shell", "pm", "path", PACKAGE_NAME]);
  const pathLine = output.trim();

  if (
    pathLine === "" ||
    pathLine.includes("No such") ||
    !pathLine.includes(PACKAGE_NAME)
  ) {
    throw new Error(
      `Android app ${PACKAGE_NAME} is not installed. Build an APK in CI and run: bun scripts/bench-android.ts --apk <apk>`
    );
  }
};

const runOnce = async (
  options: Options,
  mode: BenchMode,
  run: number
): Promise<BenchResult[]> => {
  adb(options, ["shell", "am", "force-stop", PACKAGE_NAME], true);
  adb(options, ["logcat", "-c"], true);

  const startOutput = adb(options, [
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
    throw new Error(`am start failed for ${mode}: ${startOutput.trim()}`);
  }

  const results = await waitForResults(options, mode);

  const meminfo = adb(options, ["shell", "dumpsys", "meminfo", PACKAGE_NAME]);

  return [
    { metric: "M1", run, unit: "ms", value: parseStartTime(startOutput) },
    ...results.map((result) => ({
      ...result,
      metric: result.metric,
      run,
    })),
    { metric: "M5", run, unit: "MB", value: parsePssMb(meminfo) },
  ];
};

const main = async (args: string[]) => {
  const options = parseOptions(args);
  options.serial = chooseDevice(options);

  if (options.apk === undefined) {
    ensureAppInstalled(options);
  } else {
    adb(options, ["install", "-r", options.apk]);
  }

  const all: BenchResult[] = [];

  const runMode = async (modeIndex: number): Promise<void> => {
    const mode = MODES[modeIndex];

    if (mode === undefined) {
      return;
    }

    const runRuns = async (run: number): Promise<void> => {
      if (run > options.runs) {
        return;
      }

      all.push(...(await runOnce(options, mode, run)));
      await runRuns(run + 1);
    };

    await runRuns(1);
    await runMode(modeIndex + 1);
  };

  await runMode(0);

  const summary = summarize(all);
  const required: Metric[] = ["M1", "M2", "M2v", "M3", "M5"];
  const missing = required.filter((metric) => !summary[metric]);

  if (missing.length > 0) {
    throw new Error(
      `Bench did not collect all metrics. Missing: ${missing.join(", ")}`
    );
  }

  writeFileSync(options.out, `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`Wrote ${options.out}`);
};

try {
  await main(Bun.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
