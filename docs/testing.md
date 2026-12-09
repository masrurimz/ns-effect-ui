# Testing

One gate runs everything locally and in CI.

```sh
bun run check
```

`bun run check` runs lint, format, TypeScript 7 with Effect diagnostics, formal specs, and the Vitest suite. Focused iteration runs one test file.

```sh
bun run test packages/access/test/access.test.ts
```

Vitest stays capped at two workers. This host is shared. Never raise the cap for local runs.

## Allocation

Budget follows the Testing Trophy. Static checks form the base. Integration tests carry the bulk. End to end tests stay fewest. Formal specs sit beside static checks for lifecycle laws that examples cannot cover.

| Layer | Where it lives here | Rule |
| --- | --- | --- |
| Static | oxlint, oxfmt, `tsc` 7 with Effect diagnostics, slice and dependency lint tests | Zero violations. No weakened rules |
| Unit | `packages/access`, `packages/domain`, contracts, type-level assertions | Pure logic with no collaborators |
| Integration | `packages/db/test` on real Postgres, `apps/api/test` over HTTP, shared-app Layer tests, MasonHost kit tests | Bulk of new tests |
| Formal | `specs/formal` TLA+ checked by everystate | Lifecycle and concurrency invariants only. Bounded constants |
| End to end | Web journeys through the `verify-web` skill on an isolated stack, Android bench smoke through the CI-built APK | Few golden paths. Run on demand for user-visible changes, not in the gate |

## Oracle rules

Stateful and generated tests follow the TanStack Oracle Testing Rubric. The short card below is the review gate for this repo.

- Contract. Name the promised law and its source. Access laws live in `packages/access/src/grants.ts`. Reorg laws live in `packages/db/src/reorgs/schema.ts`.
- Independence. Expected results come from a model that does not reuse production machinery. `scopeWhere` in SQL is judged by `decide` in TypeScript and the reverse.
- Production path. Exercise the real entry point. Compare public observations. Postgres rows, HTTP responses, and Layer results count. Internal helpers do not.
- Calibration. Every oracle ships a wrong variant that must fail. Everystate harness variants set one guard false and must break the named invariant. The scope oracle rejects an allow-all filter on seeded trees.
- Replay. Seeded campaigns stay reproducible. The default campaign is fixed seed 0 over 25 histories. Set `SCOPE_ORACLE_SEED` and `SCOPE_ORACLE_RUN` to replay one history. Set `SCOPE_ORACLE_RANDOM=1` for a random campaign.

```sh
SCOPE_ORACLE_SEED=7 SCOPE_ORACLE_RUN=3 bun run test packages/db/test/access/scope-equivalence.test.ts
```

- Boundaries. Boundary laws need witnesses on both sides. Delegation dies at `now >= expiresAt` and at `now >= revokedAt`. Exact-instant witnesses live in the delegated agents suite. Edge ranges require `validTo > validFrom` or a null `validTo`.

## Poteto gate

Every test answers two imagined edits.

1. Break the behavior. The test must fail.
2. Change internals only. The test must pass.

Assert observable results through public interfaces. Assert error types where callers branch on type. Delete tests that fail the second edit.

## Formal specs

`specs/formal` holds TLA+ models for concurrent agent writes against a delegation revoke, the delegation lifecycle, and the reorg due flow. Everystate checks them without Java. The `verify-formal` skill maps each model action to code and explains how to read a counterexample.

```sh
bun run check:formal
```

The harness at `scripts/formal-check.ts` asserts three things per model. The real configuration passes every invariant. Each guard-off variant breaks its named invariant. The good trace conforms and the bad trace mismatches. The traces are hand-written JSONL from the scenarios in the witness tests, one line per state. They are not recordings of real runs.

Local everystate runs stay capped at `-workers 2`. CI may raise it.

## Agent skills

- `.agents/skills/verify-web` starts an isolated web, API and Postgres stack, drives JSON journeys in Chromium, and keeps screenshots and step logs in `artifacts/verify/<run>/`.
- `.agents/skills/verify-formal` covers the TLA+ models, their mapping to code, and what to do when covered code changes.
- `.agents/skills/oracle-tests` gives the steps to write and review an oracle test against the card above.

## Bun tooling decisions

- Vitest stays. `@effect/vitest` layer helpers and root aliases drive the suite. `bun test` fails on these files today. Probed suites error because imports register into the Vitest runner. Upstream Bun test support for Effect is an open request with an unmerged compatibility PR. Revisit when that ships.
- TypeScript 7 is the one checker. Every workspace `check` script runs `tsc --noEmit` from the catalog TypeScript 7.0.2. `postinstall` runs `effect-tsgo patch --typescript`, the official Effect TS7 integration, so that `tsc` also reports the Effect diagnostics as ordinary errors. Repo projects extend `tsconfig.effect.json`, which carries the plugin and its rule severities. The vendored `packages/ui-nativescript*` extend plain `tsconfig.base.json` and get type checking without the repo's Effect rules. A planted `Math.random()` failed the shared-app check with `effect(globalRandom)`, which proves the rules run.
- Native `bun check` stays out. The Bun 1.4.4 checker reports 129 inference errors in shared-app that `tsc` 7.0.2 does not report on the same files. Revisit when the two agree.
- Shared versions live in the root catalog. `effect`, the `@effect/platform-*` packages, `@effect/vitest`, `drizzle-orm`, `typescript`, `vite`, `tailwindcss`, and `@types/node` resolve through `catalog:` in workspace manifests. Change a version in the root `package.json` workspaces catalog only.
- Workspace checks run sequentially locally through `bun run --sequential --filter '*' check`. Filter patterns select by name, path, or dependency relation. Dependents of a package run with `bun --filter '...@ns-effect-ui/domain' check`. CI runs the same filter with `--parallel` in its own job.
- Oxc lint and format stay. Native binaries already beat JS equivalents here.
- CI setup lives in one composite action. `.github/actions/setup-bun` pins Bun 1.4.4 and runs `bun install --frozen-lockfile`. Every job starts with checkout plus that action.

## Revisit triggers

- Turborepo. Revisit when the CI gate stays over ten minutes or workspaces pass twenty five.
- Bun test runner. Revisit when upstream Effect ships Bun test support. Third-party adapters exist today and stay out of the gate.
- Workers test pool. Revisit only if a Cloudflare Worker is deployed. This repo runs a Bun API server today.
