# CI and Android benchmark

This guide covers the GitHub Actions builds and the Android benchmark. Use it when you push code, need a native build, or need a new `bench.json`.

## CI jobs

`ci.yml` runs on pushes and pull requests that target `main`.

| Job | What it does | Artifact |
| --- | --- | --- |
| `lint` | Installs with `bun install --frozen-lockfile`, then runs `bun run lint` and `bun run fmt`. | None |
| `types` | Installs with `bun install --frozen-lockfile`, which runs the `effect-tsgo patch` postinstall, then runs every workspace `check` script in parallel. | None |
| `formal` | Installs with `bun install --frozen-lockfile`, then runs `bun run check:formal`. | None |
| `test` | Installs with `bun install --frozen-lockfile`, then runs `bun run test`. | None |
| `web` | Installs with `bun install --frozen-lockfile`, then runs `bun run build:web`. | None |
| `android` | Sets up JDK 21, Node 26 LTS, and the Bun workspace. It runs the pinned workspace NativeScript CLI with `bun run ns`, selects Bun as its package manager, and runs `ns build android` from `apps/mobile`. | `android-apk`, with `app.apk` at the artifact root |
| `ios` | Sets up Node 26 LTS and the Bun workspace on a macOS runner. It runs the pinned workspace NativeScript CLI with `bun run ns`, selects Bun as its package manager, and runs `ns build ios` from `apps/mobile`. The default build targets the simulator. | `ios-simulator-app`, a gzipped tarball that contains the simulator `.app` bundle |

Bun installs dependencies and runs every script. Node is only the runtime for the NativeScript CLI. Under the Bun runtime (`bun --bun ns`) the CLI 9.1.2 prints nothing, exits 0, and builds nothing. The artifact upload catches that false pass because it fails when the file is missing.

Every job checks out the repo, then runs `.github/actions/setup-bun`. That composite action pins Bun 1.4.4 and runs `bun install --frozen-lockfile`.

The Android command uses `--copy-to` only to write the debug APK to a named file for upload. The iOS job archives the result from `apps/mobile/platforms/ios/build/Debug-iphonesimulator`.

## Android benchmark

`bench.yml` runs in two ways.

1. After a successful `ci.yml` run on `main`.
2. When you start it manually. A manual run selects the latest successful `ci.yml` run on `main`.

The benchmark checks out the selected CI commit, downloads its `android-apk` artifact, enables KVM, starts an API 35 x86_64 emulator, and runs:

```sh
bun scripts/bench-android.ts --apk android-apk/app.apk --runs 5 --out bench.json
```

The workflow uploads `bench.json` as the `bench-results` artifact.

## Run the benchmark locally

Start an Android emulator before you run the next command. The benchmark script installs the APK through `adb`. It does not build an APK, so you do not need a local JDK for this step.

1. Find the latest successful CI run on `main`:

   ```sh
   run_id=$(gh run list --workflow ci.yml --branch main --status success --limit 1 --json databaseId --jq '.[0].databaseId')
   ```

2. Download `android-apk` from that run:

   ```sh
   gh run download "$run_id" --name android-apk --dir android-apk
   ```

3. Confirm that `adb` sees the emulator:

   ```sh
   adb devices
   ```

4. Run the benchmark:

   ```sh
   bun scripts/bench-android.ts --apk android-apk/app.apk --runs 5 --out bench.json
   ```

The script exits without a result when no device is available. Fix the emulator or `adb` connection, then run the command again.
