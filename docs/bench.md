# Android bench

This guide runs the NativeScript Android performance bench with adb. It does not build an APK. CI builds the APK because local builds need Java.

## Prerequisites

- Android emulator or device visible to adb.
- The debug APK built by CI, for example `android-apk/app.apk`.
- Bun 1.4.4 and the workspace dependencies installed.

## Launching one bench mode

The app reads the `benchMode` launch intent extra in `apps/mobile/src/main.ts`. A normal launch without that extra mounts the sample app.

```sh
adb shell am start -W -n org.nativescript.effectui/com.tns.NativeScriptActivity -e benchMode rows
```

Replace `rows` with one of these values.

- `rows` mounts 500 plain rows and reports M2.
- `list` mounts the same rows through the vendored virtual list and reports M2v.
- `update` mounts 500 plain rows and reports 20 M3 samples for one row text change.

## Running the bench

```sh
bun scripts/bench-android.ts --apk android-apk/app.apk --runs 5 --out bench.json
```

The runner installs the APK with adb, starts each mode, reads `BENCH_RESULT` lines from logcat, adds M1 from `am start -W`, adds M5 from `dumpsys meminfo`, and writes `bench.json`.

## Metrics

- M1 is total app start time in milliseconds from `am start -W`.
- M2 is mount time for 500 plain rows in milliseconds. The app measures from mount start to the next animation frame.
- M2v is mount time for the same rows through the virtual list in milliseconds.
- M3 is time in milliseconds from one row text message to the next animation frame.
- M5 is total PSS in MB from `dumpsys meminfo`.

## No device

If no device is available or the app is not installed, the runner exits with a message instead of writing partial results.
