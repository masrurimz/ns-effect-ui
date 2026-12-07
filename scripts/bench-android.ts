import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { parseLogcat, parsePssMb, parseStartTime, summarize, type BenchResult, type Metric } from './bench-parse.ts';

const PACKAGE_NAME = 'org.nativescript.effectui';
const ACTIVITY = 'com.tns.NativeScriptActivity';
const MODES = ['rows', 'list', 'update'] as const;
type BenchMode = (typeof MODES)[number];

type Options = {
  apk?: string;
  runs: number;
  out: string;
  serial?: string;
};

const parseOptions = (args: string[]): Options => {
  const options: Options = { runs: 5, out: 'bench.json' };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (arg === '--apk') options.apk = args[++i]!;
    else if (arg === '--runs') options.runs = Number(args[++i]!);
    else if (arg === '--out') options.out = args[++i]!;
    else if (arg === '--serial') options.serial = args[++i]!;
    else if (arg === '--help' || arg === '-h') throw new Error('Usage: bun scripts/bench-android.ts [--apk <path>] [--runs 5] [--out bench.json] [--serial <adb-serial>]');
  }
  if (!Number.isInteger(options.runs) || options.runs < 1) throw new Error('--runs must be a positive integer');
  return options;
};

const adb = (options: Options, args: string[], allowFailure = false): string => {
  const fullArgs = options.serial ? ['-s', options.serial, ...args] : args;
  const result = spawnSync('adb', fullArgs, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (result.error) throw result.error;
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (!allowFailure && result.status !== 0) throw new Error(`adb ${args.join(' ')} failed: ${output.trim() || 'no output'}`);
  return output;
};

const chooseDevice = (options: Options): string => {
  if (options.serial) {
    adb(options, ['shell', 'echo', 'ok'], true);
    return options.serial;
  }
  const output = adb(options, ['devices']);
  const devices = output
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter(([serial, state]) => serial && state === 'device')
    .map(([serial]) => serial!);
  if (devices.length === 0) {
    console.error('No ADB device or emulator is available. Start an emulator or connect a device, then rerun the bench.');
    process.exit(1);
  }
  if (devices.length > 1) {
    console.error(`More than one ADB device is available (${devices.join(', ')}). Rerun with --serial <id>.`);
    process.exit(1);
  }
  return devices[0]!;
};

const expectedMetric = (mode: BenchMode): Metric => (mode === 'list' ? 'M2v' : mode === 'rows' ? 'M2' : 'M3');

const waitForResults = async (options: Options, mode: BenchMode): Promise<BenchResult[]> => {
  const metric = expectedMetric(mode);
  const required = mode === 'update' ? 20 : 1;
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const logcat = adb(options, ['logcat', '-d']);
    const results = parseLogcat(logcat).filter((result) => result.metric === metric);
    if (results.length >= required) return results.slice(-required);
    await Bun.sleep(250);
  }
  throw new Error(`Bench mode ${mode} did not emit ${required} ${metric} result(s) from logcat`);
};

const ensureAppInstalled = (options: Options) => {
  const output = adb(options, ['shell', 'pm', 'path', PACKAGE_NAME]);
  const pathLine = output.trim();
  if (!pathLine || pathLine.includes('No such') || !pathLine.includes(PACKAGE_NAME)) {
    console.error(`Android app ${PACKAGE_NAME} is not installed. Build an APK in CI and run: bun scripts/bench-android.ts --apk <apk>`);
    process.exit(1);
  }
};

const main = async (args: string[]) => {
  const options = parseOptions(args);
  options.serial = chooseDevice(options);

  if (options.apk) {
    adb(options, ['install', '-r', options.apk]);
  } else {
    ensureAppInstalled(options);
  }

  const all: BenchResult[] = [];
  for (const mode of MODES) {
    for (let run = 1; run <= options.runs; run += 1) {
      adb(options, ['shell', 'am', 'force-stop', PACKAGE_NAME], true);
      adb(options, ['logcat', '-c'], true);
      const startOutput = adb(options, ['shell', 'am', 'start', '-W', '-n', `${PACKAGE_NAME}/${ACTIVITY}`, '-e', 'benchMode', mode]);
      if (startOutput.includes('Error:')) throw new Error(`am start failed for ${mode}: ${startOutput.trim()}`);
      all.push({ metric: 'M1', value: parseStartTime(startOutput), unit: 'ms', run });

      const results = await waitForResults(options, mode);
      all.push(...results.map((result) => ({ ...result, metric: result.metric as Metric, run })));

      const meminfo = adb(options, ['shell', 'dumpsys', 'meminfo', PACKAGE_NAME]);
      all.push({ metric: 'M5', value: parsePssMb(meminfo), unit: 'MB', run });
    }
  }

  const summary = summarize(all);
  const required: Metric[] = ['M1', 'M2', 'M2v', 'M3', 'M5'];
  const missing = required.filter((metric) => !summary[metric]);
  if (missing.length) {
    console.error(`Bench did not collect all metrics. Missing: ${missing.join(', ')}`);
    process.exit(1);
  }

  writeFileSync(options.out, `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`Wrote ${options.out}`);
};

main(Bun.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
