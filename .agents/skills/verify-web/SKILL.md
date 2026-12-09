---
name: verify-web
description: Drive the real web app (Vite web, Bun API, Postgres) in a browser and capture proof. Use when a change touches packages/shared-app, apps/web, apps/api, packages/db or auth and you must show the user-visible result, or when a PR needs before/after evidence.
---

# Verify the web app

The web app is the shared Effect UI app mounted by `apps/web` (Vite), talking to `apps/api` (Bun) over `/api` and `/rpc`, backed by Postgres with row-level security. Each verification run gets its own Postgres container and its own free ports, so runs never touch the user's dev stack or each other. Unit, integration and formal checks live in `docs/testing.md`. This skill covers what a user sees.

Other surfaces: iOS and Android build in CI only (`docs/ci.md`). Desktop hosts have no driver here. Do not report them verified from a web run.

## Launch

```sh
bun .agents/skills/verify-web/scripts/stack.ts up <run>
```

`<run>` is a short name, for example the branch or `pr1`. The script starts `postgres:17-alpine` on tmpfs, runs `bun run db:migrate` as the owner (it retries until Postgres finishes its init scripts), starts the API as the `ns_app` role and Vite with `API_BASE_URL` pointing at that API. It prints `READY http://127.0.0.1:<port> ...` only after `/api/health` answers through the Vite proxy. The database starts empty. Journeys create their own users.

Run it under the host resource cap when the machine is shared: `systemd-run --user --scope -q -p MemoryMax=8G -p CPUQuota=200% bun ...`.

## Doctor

```sh
bun .agents/skills/verify-web/scripts/stack.ts doctor <run>
```

Read-only. Checks the container, both processes, `/api/health` on the API, the app shell on Vite, and `/api/health` through the proxy. Run it first whenever a step looks wrong. Every line must say `OK`.

## Drive

```sh
VERIFY_BROWSER=/usr/bin/chromium bun .agents/skills/verify-web/scripts/drive.ts .agents/skills/verify-web/journeys/<journey>.json <run>
```

A journey is a JSON array of steps, run in a fresh browser context (no stored token). Steps:

| Step | Fields | Meaning |
| --- | --- | --- |
| `goto` | `path` | Open a path on the run's web origin |
| `reload` | | Reload the page |
| `click` | `id` or `label` or `text` | Click by element id, accessible label, or exact text |
| `fill` | target, `value` | Type into an input |
| `expect` | target, optional `has`, optional `gone` | Wait for visible, for text inside it, or for it to disappear |
| `sql` | `query`, `equals` | Read Postgres as the owner and compare the single value |
| `shot` | `name` | Full-page screenshot |

Prefer the element ids the app already sets (`email-input`, `new-task-btn`, `stat-total`, ...). The feature map lists them per feature. Without `VERIFY_BROWSER` the driver uses Playwright's own Chromium, installed by `bunx playwright-core install chromium`.

Each feature file in [`features/`](features/README.md) says which journey covers it and what the end state proves. Run the journeys in the order the map gives, because later ones sign in as the user an earlier one created.

## Evidence

The driver writes `artifacts/verify/<run>/<journey>/`: `steps.log` (every step with PASS or FAIL and the observed value), one PNG per `shot`, `failed-NN.png` on failure, and the browser console errors. It clears that folder at the start of each journey run. A proof needs:

- the user action and the resulting state, not only the last screen
- a second view of every write: a `reload` and a `sql` read of the stored row
- zero console errors, or each one named in the report

Journeys go through the real sign-up, sign-in and task screens. Add a step to the journey instead of calling the API or the database to set state, except `sql` reads that confirm a side effect.

## Cleanup

```sh
bun .agents/skills/verify-web/scripts/stack.ts down <run>
```

Stops only the API and Vite process groups this run started and removes its container and `.verify/<run>/`. Evidence in `artifacts/verify/<run>/` stays. Both folders are git-ignored. Run `down` after a failed attempt too, then `up` again. A stale run makes `up` refuse to start.

## Adding a journey

Write the steps from the user's side, run it, and confirm it can fail: change one `has` or `equals` to a wrong value and see `FAILED`. Add or update the feature file in the same change.
